"""Fertilizer plan and reminders (proposal section 5.5)."""
from datetime import date, timedelta

from django.db.models import Q

from irrigation.models import FertilizerApplication, FertilizerRule, Notification

from .calculations import fertilizer_kg
from .config import get_setting
from .notify import notify


def rules_for_field(field):
    """Rules of the field's crop that match its soil fertility (or apply to any soil)."""
    return (
        FertilizerRule.objects.select_related("growth_stage")
        .filter(growth_stage__crop_id=field.crop_id)
        .filter(Q(soil_fertility=field.soil_fertility) | Q(soil_fertility="any"))
        .order_by("apply_on_day", "id")
    )


def plan_for_field(field):
    """Every dose for the field's season with its due date, amount for the field's area and status."""
    applications = {(a.fertilizer_rule_id, a.due_date): a for a in field.fertilizer_applications.all()}
    plan = []
    for rule in rules_for_field(field):
        due = field.planting_date + timedelta(days=rule.apply_on_day)
        kg = fertilizer_kg(rule.rate_kg_per_ha, field.area_m2)
        app = applications.get((rule.id, due))
        plan.append({
            "fertilizer_rule_id": rule.id,
            "stage": rule.growth_stage.name,
            "fertilizer_name": rule.fertilizer_name,
            "rate_kg_per_ha": float(rule.rate_kg_per_ha),
            "apply_on_day": rule.apply_on_day,
            "due_date": due,
            "recommended_kg": kg,
            "recommended_g": round(kg * 1000, 1),
            "instructions": rule.instructions,
            "source": rule.source,
            "application_id": app.id if app else None,
            "status": app.status if app else "upcoming",
        })
    return plan


def refresh_reminders(field, today=None):
    """Create 'due' applications for doses due within the reminder window, and one notification
    per field listing them. Returns the new applications."""
    if not field.is_active:
        return []
    today = today or date.today()
    window = today + timedelta(days=get_setting("fertilizer_reminder_days_before"))
    existing = set(field.fertilizer_applications.values_list("fertilizer_rule_id", "due_date"))
    created = []
    for rule in rules_for_field(field):
        due = field.planting_date + timedelta(days=rule.apply_on_day)
        if due > window or (rule.id, due) in existing:
            continue
        created.append(FertilizerApplication.objects.create(
            field=field, fertilizer_rule=rule, due_date=due,
            recommended_kg=fertilizer_kg(rule.rate_kg_per_ha, field.area_m2),
        ))
    if created:
        doses = "; ".join(
            f"{a.fertilizer_rule.fertilizer_name} {float(a.recommended_kg) * 1000:.1f} g on {a.due_date:%d %b}"
            for a in created
        )
        notify(field.owner, Notification.Type.FERTILIZER_DUE, Notification.Severity.INFO,
               f"Fertilizer due for {field.name}: {doses}.", field=field, dedupe=False,
               params={"field": field.name, "doses": [
                   {"name": a.fertilizer_rule.fertilizer_name, "grams": round(float(a.recommended_kg) * 1000, 1),
                    "date": a.due_date.isoformat()} for a in created]})
    return created


def reset_pending(field):
    """After the planting date, crop, area or soil fertility changes, drop doses not yet applied."""
    field.fertilizer_applications.filter(status=FertilizerApplication.Status.DUE).delete()

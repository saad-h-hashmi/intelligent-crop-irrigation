"""Two read-only SQL views that make the data easy to check in MySQL Workbench.

v_field_current_stage : each field, its days since planting, current growth stage and irrigation rule
v_fertilizer_plan     : every fertilizer dose each field needs, with due date and kg for the field's area
"""
from django.db import migrations

CREATE_STAGE_VIEW = """
CREATE OR REPLACE SQL SECURITY INVOKER VIEW v_field_current_stage AS
SELECT f.id AS field_id,
       f.name AS field_name,
       u.username AS owner,
       c.name AS crop,
       f.planting_date,
       DATEDIFF(CURDATE(), f.planting_date) AS days_since_planting,
       g.stage_order,
       g.name AS current_stage,
       r.irrigation_allowed,
       r.moisture_trigger_pct,
       r.moisture_min_pct,
       r.moisture_target_pct,
       r.interval_days,
       r.water_mm,
       ROUND(r.water_mm * f.area_m2, 2) AS water_per_irrigation_l
FROM field f
JOIN auth_user u ON u.id = f.owner_id
JOIN crop c ON c.id = f.crop_id
LEFT JOIN growth_stage g
       ON g.crop_id = f.crop_id
      AND DATEDIFF(CURDATE(), f.planting_date) BETWEEN g.start_day AND g.end_day
LEFT JOIN irrigation_rule r ON r.growth_stage_id = g.id
"""

CREATE_FERT_VIEW = """
CREATE OR REPLACE SQL SECURITY INVOKER VIEW v_fertilizer_plan AS
SELECT f.id AS field_id,
       f.name AS field_name,
       c.name AS crop,
       f.soil_fertility,
       g.name AS stage,
       fr.id AS fertilizer_rule_id,
       fr.fertilizer_name,
       fr.rate_kg_per_ha,
       DATE_ADD(f.planting_date, INTERVAL fr.apply_on_day DAY) AS due_date,
       ROUND(fr.rate_kg_per_ha * f.area_m2 / 10000, 4) AS recommended_kg,
       ROUND(fr.rate_kg_per_ha * f.area_m2 / 10, 1) AS recommended_g,
       fr.instructions
FROM field f
JOIN crop c ON c.id = f.crop_id
JOIN growth_stage g ON g.crop_id = f.crop_id
JOIN fertilizer_rule fr
       ON fr.growth_stage_id = g.id
      AND (fr.soil_fertility = f.soil_fertility OR fr.soil_fertility = 'any')
"""


class Migration(migrations.Migration):
    dependencies = [("irrigation", "0002_reference_data")]
    operations = [
        migrations.RunSQL(CREATE_STAGE_VIEW, "DROP VIEW IF EXISTS v_field_current_stage"),
        migrations.RunSQL(CREATE_FERT_VIEW, "DROP VIEW IF EXISTS v_fertilizer_plan"),
    ]

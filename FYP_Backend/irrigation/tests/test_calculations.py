"""Unit tests: growth-stage calculation and the formulas (proposal 5.7, unit level)."""
from datetime import date, timedelta

from django.test import TestCase

from irrigation.models import Crop, Device, Field
from irrigation.services import calculations as calc

from .helpers import make_farmer


class GrowthStageTests(TestCase):
    def setUp(self):
        self.user = make_farmer()
        self.field = Field(owner=self.user, name="F", crop=Crop.objects.get(name="Wheat"),
                           planting_date=date(2026, 11, 10), area_m2=1)

    def stage_on(self, days):
        stage = calc.current_stage(self.field, self.field.planting_date + timedelta(days=days))
        return stage.name if stage else None

    def test_wheat_stage_boundaries(self):
        self.assertEqual(self.stage_on(0), "Germination and emergence")
        self.assertEqual(self.stage_on(15), "Germination and emergence")
        self.assertEqual(self.stage_on(16), "Third leaf")
        self.assertEqual(self.stage_on(25), "Tillering")
        self.assertEqual(self.stage_on(104), "Flowering")
        self.assertEqual(self.stage_on(149), "Full maturity")

    def test_before_planting_and_after_cycle(self):
        self.assertIsNone(self.stage_on(-1))
        self.assertIsNone(self.stage_on(150))

    def test_every_crop_has_continuous_stages_with_rules(self):
        for crop in Crop.objects.all():
            stages = list(crop.stages.order_by("stage_order"))
            self.assertEqual(stages[0].start_day, 0, crop.name)
            for a, b in zip(stages, stages[1:]):
                self.assertEqual(b.start_day, a.end_day + 1, f"{crop.name}: gap after {a.name}")
            self.assertEqual(stages[-1].end_day + 1, crop.total_days, crop.name)
            for st in stages:
                self.assertTrue(hasattr(st, "irrigation_rule"), f"{crop.name} {st.name} has no rule")


class FormulaTests(TestCase):
    def test_moisture_percent(self):
        self.assertEqual(calc.moisture_pct(3960, 3960, 1500), 0.0)
        self.assertEqual(calc.moisture_pct(1500, 3960, 1500), 100.0)
        self.assertEqual(calc.moisture_pct(2730, 3960, 1500), 50.0)
        self.assertEqual(calc.moisture_pct(1000, 3960, 1500), 100.0)   # limited to 0-100

    def test_implausible_raw_values(self):
        self.assertIsNone(calc.soil_raw_problem(2500, 3960, 1500))
        self.assertIsNotNone(calc.soil_raw_problem(0, 3960, 1500))
        self.assertIsNotNone(calc.soil_raw_problem(4095, 3960, 1500))
        self.assertIsNotNone(calc.soil_raw_problem(900, 3960, 1500))    # far below the wet value

    def test_reservoir_percent(self):
        device = Device(reservoir_empty_cm=30, reservoir_full_cm=5, low_level_pct=25, critical_level_pct=10)
        self.assertEqual(calc.reservoir_pct(5, device), 100.0)
        self.assertEqual(calc.reservoir_pct(30, device), 0.0)
        self.assertEqual(calc.reservoir_pct(17.5, device), 50.0)
        self.assertIsNone(calc.reservoir_pct(0, device))                # no echo
        self.assertEqual(calc.reservoir_state(8, device), "critical")
        self.assertEqual(calc.reservoir_state(20, device), "low")
        self.assertEqual(calc.reservoir_state(None, device), "unknown")

    def test_water_and_fertilizer_amounts(self):
        self.assertEqual(calc.water_litres(85, 0.05), 4.25)             # 1 mm on 1 m2 = 1 L
        self.assertEqual(calc.pump_seconds(4.25, 20), 213)              # 4250 mL / 20 mL/s
        self.assertIsNone(calc.pump_seconds(4.25, None))
        self.assertEqual(calc.litres_from_seconds(60, 20), 1.2)
        self.assertEqual(calc.fertilizer_kg(184.8, 10000), 184.8)       # 1 ha
        self.assertEqual(calc.fertilizer_kg(184.8, 0.05), 0.0009)

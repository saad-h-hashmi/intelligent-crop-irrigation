"""Builds irrigation/migrations/0002_reference_data.py from the sourced values below.
Run once; the generated migration is self-contained (literal data)."""
import pprint, textwrap

UREA_N, DAP_N, DAP_P, SOP_K = 0.46, 0.18, 0.46, 0.50
ACRE_TO_HA = 2.47105          # kg/acre * 2.47105 = kg/ha
BAG = 50                       # kg per bag

def r1(x): return round(x + 1e-9, 1)

SRC = {
 "pmd": "Pakistan Meteorological Department (PMD), Regional Agromet Centre Faisalabad: 'Wheat Crop Development in Central Punjab (Faisalabad, 2022-23)', phenological observations for variety Arooj-2022 sown 10 Nov 2022 (days = days after sowing). https://namc.pmd.gov.pk/assets/crop-reports/1038294586Model-crop-report-Faisalabad-wheat-2022-23.pdf",
 "fao56_t11": "FAO Irrigation and Drainage Paper 56 (Allen et al., 1998), Table 11 - lengths of crop development stages. https://www.fao.org/4/x0490e/x0490e0b.htm",
 "fao56_t22": "FAO-56 Table 22 - soil water depletion fraction p and root depth Zr. https://www.fao.org/4/x0490e/x0490e0e.htm",
 "fao56_t19": "FAO-56 Table 19 - loam available water 0.13-0.18 m3/m3 (midpoint 155 mm per m of root depth). https://www.fao.org/4/x0490e/x0490e0c.htm",
 "fao2004": "FAO (2004) Fertilizer Use by Crop in Pakistan, Chapter 4, Table 4 and application guidance. https://www.fao.org/4/y5460e/y5460e08.htm",
 "rri_rice": "Agriculture Department Punjab - Rice Research Institute Kala Shah Kaku variety list: Super Basmati, sowing 1-25 June, maturity 115 days. https://agripunjab.punjab.gov.pk/node/9621",
 "tdap_rice": "TDAP Pakistan Rice page: Super Basmati and Basmati 515 maturity 115 days, nursery sowing 1-25 June. https://agro.tdap.gov.pk/?p=2299",
 "cane_phases": "Technology Times (Pakistan), sugarcane growth phases: germination to 30-35 days, tillering 45-120, grand growth 120-270, maturity and ripening 270-360 days after planting. https://technologytimes.pk/?p=37498",
 "sindh_irr": "Agriculture Department Sindh, crop irrigation guidance: maize needs 6-8 irrigations, the first 3-4 weeks after sowing; sugarcane needs 30-33 irrigations, every 15 days in winter and weekly in summer. https://agri.sindh.gov.pk/irrigation",
 "sindh_cane": "Agriculture Department Sindh, About Sugarcane: autumn planting first week of September to mid-October, spring planting mid-February to end of March (Punjab and Sindh). https://agri.sindh.gov.pk/about-sugarcane",
 "punjab_maize": "Punjab Agriculture Department advice for spring maize, medium-fertile land (Business Recorder, 30 Jan 2010): 2 bags DAP + 2 bags potassium sulphate at sowing; 1 bag urea at about 1 foot; 1 bag at 2.5-3 feet; 1.5 bags at flowering. https://fp.brecorder.com/2010/01/201001301014055",
 "dawn_maize": "Dawn, 'Maize: cereal with a variety of uses' (12 Mar 2007): irrigation every 10-15 days, 6-9 irrigations in all; spring maize sown 1st week Feb to 1st week Mar. https://www.dawn.com/news/236949",
 "app_wheat": "Punjab Agriculture Department wheat water guidelines (APP, 14 Jan 2025): first water 20-25 days after sowing, second 80-90 days, third 125-130 days. https://www.app.com.pk/?p=924470",
 "app_rice": "Agriculture Department advisory (APP, 10 Jul 2026): transplant into 1-1.5 inch standing water, keep about 2 inches in the first week and not more than 3 inches. https://www.app.com.pk/?p=1242959",
}

# ------------------------------------------------------------------ crops
crops = [
 dict(name="Wheat", total_days=150, notes=(
   "Irrigated wheat, central Punjab. Day 0 = sowing date. Stage days follow the PMD Faisalabad 2022-23 "
   "observations (sown 10 Nov, full maturity by day 149). Punjab Agriculture Department advises finishing "
   "sowing in irrigated areas by 20 November.")),
 dict(name="Rice (Basmati)", total_days=115, notes=(
   "Transplanted basmati rice, Punjab. Day 0 = TRANSPLANTING date (enter the transplanting date as the "
   "field's planting date). Nursery is sown 1-25 June; Super Basmati is listed at 115 days to maturity "
   "(RRI Kala Shah Kaku), taken here as counted from transplanting. The 115 days are split into the four "
   "FAO-56 stages in FAO's rice proportions (30:30:60:30) because no Pakistani stage-length table was found.")),
 dict(name="Maize (Spring)", total_days=140, notes=(
   "Spring maize, Punjab: sown mid-January to end of February (Punjab Agriculture Department) or first week "
   "of February to first week of March (Dawn). Day 0 = sowing date. Stage lengths from FAO-56 Table 11, "
   "maize (grain) planted Dec/Jan in an arid climate (25/40/45/30 days). Autumn maize (sown late July to "
   "mid-August) is not modelled separately.")),
 dict(name="Sugarcane", total_days=360, notes=(
   "Sugarcane plant crop. Day 0 = planting date. Spring planting mid-February to end of March, autumn "
   "planting early September to mid-October (Agriculture Department Sindh). Growth phases from Technology "
   "Times (Pakistan). Fertilizer split days assume spring planting around early March.")),
]

# ------------------------------------------------------------------ stages
# (crop, order, name, start, end, source-key)
S = []
wheat_stages = [("Germination and emergence",0,15),("Third leaf",16,24),("Tillering",25,59),
  ("Shooting (stem elongation)",60,94),("Heading",95,103),("Flowering",104,117),
  ("Milk maturity",118,134),("Wax maturity",135,143),("Full maturity",144,149)]
for i,(n,a,b) in enumerate(wheat_stages,1):
    S.append(("Wheat",i,n,a,b,SRC["pmd"]))
rice_src = ("Total 115 days after transplanting: " + SRC["rri_rice"] + " | Split in FAO-56 rice proportions 30:30:60:30 -> 23/23/46/23 days: "
            + SRC["fao56_t11"] + " | Panicle initiation 35-40 days after transplanting (inside the development stage): " + SRC["fao2004"])
for i,(n,a,b) in enumerate([("Initial (establishment)",0,22),("Development (tillering to panicle initiation)",23,45),
                            ("Mid-season (booting, flowering, grain filling)",46,91),("Late season (ripening)",92,114)],1):
    S.append(("Rice (Basmati)",i,n,a,b,rice_src))
maize_src = "FAO-56 Table 11, maize (grain), planted Dec/Jan, arid climate: 25/40/45/30 days. " + SRC["fao56_t11"]
for i,(n,a,b) in enumerate([("Initial (emergence and early growth)",0,24),("Development (vegetative growth)",25,64),
                            ("Mid-season (tasseling, silking, grain filling)",65,109),("Late season (maturity)",110,139)],1):
    S.append(("Maize (Spring)",i,n,a,b,maize_src))
cane_src = SRC["cane_phases"] + " | Days 36-44 (between end of germination and start of tillering) are kept in the first stage."
for i,(n,a,b) in enumerate([("Germination and establishment",0,44),("Tillering",45,119),
                            ("Grand growth",120,269),("Maturity and ripening",270,359)],1):
    S.append(("Sugarcane",i,n,a,b,cane_src))

# ------------------------------------------------------------------ irrigation rules
def trig_note(p, crop):
    return (f"Trigger = 100 - 100 x p, with p = {p} for {crop} ({SRC['fao56_t22']}); the calibrated moisture % is treated "
            "as an approximation of available soil water. Minimum and target % are prototype defaults.")
def water_note_upland(p, zr, crop, mm):
    return (f"Water {mm} mm = p {p} x 155 mm/m (loam) x {zr} m root depth ({crop}, lower end of FAO-56 Table 22 range); "
            + SRC["fao56_t19"])

R = {}  # (crop, order) -> dict
# Wheat
wn = trig_note(0.55, "wheat") + " " + water_note_upland(0.55, 1.0, "wheat", 85)
wi = ("Interval: prototype default from PMD Faisalabad 2022-23 irrigation dates (days 26, 62, 106, 117 after sowing; " + SRC["pmd"] + ") and " + SRC["app_wheat"])
wheat_rules = {1:(True,None),2:(True,None),3:(True,35),4:(True,40),5:(True,12),6:(True,12),7:(True,12),8:(False,None),9:(False,None)}
for o,(allowed,iv) in wheat_rules.items():
    extra = ""
    if not allowed:
        extra = " No irrigation from wax maturity on: the PMD 2022-23 crop had its last irrigation on day 117 and the Punjab schedule ends by day 125-130."
    if o in (1,2):
        extra = " No calendar irrigation before tillering (first water is due 20-25 days after sowing); soil moisture still protects the seedlings."
    R[("Wheat",o)] = dict(allowed=allowed, trig=45, mn=35, tgt=85, iv=iv, mm=85, src=wn+" | "+wi+extra)
# Rice
rn = (trig_note(0.20, "rice (FAO-56 footnote: 0.20 of saturation)", ) + " Water 50 mm = about 2 inches of standing water: " + SRC["app_rice"]
      + " No calendar interval: rice is kept near saturation, so soil moisture decides.")
for o in (1,2,3,4):
    R[("Rice (Basmati)",o)] = dict(allowed=True, trig=80, mn=70, tgt=95, iv=None, mm=50, src=rn)
# Maize
mn_ = trig_note(0.55, "maize") + " " + water_note_upland(0.55, 1.0, "maize", 85)
for o,iv,extra in ((1,None," No calendar irrigation in the initial stage: first irrigation 3-4 weeks after sowing ("+SRC["sindh_irr"]+")."),
                   (2,12," Interval 12 days = middle of the 10-15 day interval in "+SRC["dawn_maize"]),
                   (3,12," Interval 12 days = middle of the 10-15 day interval in "+SRC["dawn_maize"]),
                   (4,None," No calendar irrigation in the late season (prototype choice); soil moisture decides.")):
    R[("Maize (Spring)",o)] = dict(allowed=True, trig=45, mn=35, tgt=85, iv=iv, mm=85, src=mn_+extra)
# Sugarcane
cn = trig_note(0.65, "sugarcane") + " " + water_note_upland(0.65, 1.2, "sugarcane", 121)
season = (" Interval from " + SRC["sindh_irr"] + " Stage-to-season mapping assumes spring planting (Feb-Mar): "
          "germination in the cooler months (15 days), tillering and grand growth in summer (7 days), "
          "maturity in winter (15 days).")
for o,iv,extra in ((1,15,season),(2,7,season),(3,7,season),(4,15,season)):
    R[("Sugarcane",o)] = dict(allowed=True, trig=35, mn=25, tgt=85, iv=iv, mm=121, src=cn+extra)

# ------------------------------------------------------------------ fertilizer rules
F = []  # (crop, order, fertility, name, rate, day, instructions, source)
conv = "Converted to products with standard grades urea 46% N, DAP 18% N + 46% P2O5, SOP (potassium sulphate) 50% K2O."
def fao_levels(nlo, nhi, plo, phi, k):
    return {"high":(nlo,plo,k), "medium":((nlo+nhi)/2,(plo+phi)/2,k), "low":(nhi,phi,k)}
lvl_note = "Low end of the FAO range used for high-fertility soil, high end for low-fertility soil, midpoint for medium (midpoint is this project's interpolation)."

# Wheat
wsrc = ("FAO 2004 Table 4, wheat irrigated Punjab: N 75-160, P2O5 60-110, K2O 60 kg/ha. Timing: all P and K and half of N before sowing, other half with the 1st or 2nd irrigation. "
        + SRC["fao2004"] + " " + lvl_note + " " + conv)
for fert,(N,P,K) in fao_levels(75,160,60,110,60).items():
    dap = P/DAP_P; dapN = dap*DAP_N; half = N/2
    F.append(("Wheat",1,fert,"DAP (18-46-0)",r1(dap),0,
      f"Before sowing: broadcast and mix into the soil together with the SOP and the first urea dose. Supplies {r1(P)} kg P2O5 and {r1(dapN)} kg N per ha.",wsrc))
    F.append(("Wheat",1,fert,"SOP (potassium sulphate, 0-0-50)",r1(K/SOP_K),0,
      f"Before sowing, with the DAP. Supplies {r1(K)} kg K2O per ha.",wsrc))
    F.append(("Wheat",1,fert,"Urea (46% N)",r1((half-dapN)/UREA_N),0,
      f"Before sowing: first half of the nitrogen ({r1(half)} kg N/ha) minus the N already in the DAP.",wsrc))
    F.append(("Wheat",3,fert,"Urea (46% N)",r1(half/UREA_N),25,
      f"Second half of the nitrogen ({r1(half)} kg N/ha), top-dressed with the first or second irrigation. On light (sandy) soils FAO 2004 advises splitting the nitrogen into three doses; the Punjab Agriculture Department advises 2-3 equal doses.",wsrc))
# Rice
rsrc = ("FAO 2004 Table 4, paddy Punjab: N 75-160, P2O5 67, K2O 60 kg/ha. Timing: P, K and half of N before transplanting (worked into the mud, not into standing water); other half at panicle initiation, 35-40 days after transplanting. "
        + SRC["fao2004"] + " " + lvl_note + " " + conv)
for fert,(N,P,K) in fao_levels(75,160,67,67,60).items():
    dap = P/DAP_P; dapN = dap*DAP_N; half = N/2
    F.append(("Rice (Basmati)",1,fert,"DAP (18-46-0)",r1(dap),0,
      f"Before transplanting: work into the puddled soil with the SOP and first urea dose. Supplies {r1(P)} kg P2O5 and {r1(dapN)} kg N per ha.",rsrc))
    F.append(("Rice (Basmati)",1,fert,"SOP (potassium sulphate, 0-0-50)",r1(K/SOP_K),0,
      f"Before transplanting, with the DAP. Supplies {r1(K)} kg K2O per ha.",rsrc))
    F.append(("Rice (Basmati)",1,fert,"Urea (46% N)",r1((half-dapN)/UREA_N),0,
      f"Before transplanting: first half of the nitrogen ({r1(half)} kg N/ha) minus the N already in the DAP. Work into the mud, not into standing water.",rsrc))
    F.append(("Rice (Basmati)",2,fert,"Urea (46% N)",r1(half/UREA_N),35,
      f"At panicle initiation (35-40 days after transplanting): second half of the nitrogen ({r1(half)} kg N/ha). Apply on dry soil, then flood-irrigate.",rsrc))
# Maize (Punjab Agri Dept, per acre -> per ha)
msrc = SRC["punjab_maize"] + f" Converted: 1 bag = {BAG} kg, 1 kg/acre = {ACRE_TO_HA} kg/ha. Day numbers for the urea doses are approximate; the crop height is the real cue."
for order,name,bags,day,instr in (
    (1,"DAP (18-46-0)",2,0,"At sowing: 2 bags per acre (medium-fertile land). Adjust after a soil test."),
    (1,"SOP (potassium sulphate, 0-0-50)",2,0,"At sowing: 2 bags per acre (medium-fertile land)."),
    (2,"Urea (46% N)",1,25,"When the crop is about 1 foot tall: 1 bag per acre."),
    (2,"Urea (46% N)",1,45,"When the crop is about 2.5-3 feet tall: 1 bag per acre."),
    (3,"Urea (46% N)",1.5,65,"At flowering (tasseling): 1.5 bags per acre.")):
    F.append(("Maize (Spring)",order,"any",name,r1(bags*BAG*ACRE_TO_HA),day,instr,msrc))
# Sugarcane
csrc = ("FAO 2004 Table 4, sugar cane Punjab: N 170-270, P2O5 60-110, K2O 60-120 kg/ha. Timing: all P, K and 1/3 of N at planting in the furrows below the setts; the other 2/3 of N in two splits, 1/3 in April and 1/3 in May (days 30 and 60 assume spring planting around early March). "
        + SRC["fao2004"] + " " + lvl_note + " " + conv)
for fert,(N,P,K) in {"high":(170,60,60),"medium":(220,85,90),"low":(270,110,120)}.items():
    dap = P/DAP_P; dapN = dap*DAP_N; third = N/3
    F.append(("Sugarcane",1,fert,"DAP (18-46-0)",r1(dap),0,
      f"At planting, in the furrows below the setts. Supplies {r1(P)} kg P2O5 and {r1(dapN)} kg N per ha.",csrc))
    F.append(("Sugarcane",1,fert,"SOP (potassium sulphate, 0-0-50)",r1(K/SOP_K),0,
      f"At planting, in the furrows below the setts. Supplies {r1(K)} kg K2O per ha.",csrc))
    F.append(("Sugarcane",1,fert,"Urea (46% N)",r1((third-dapN)/UREA_N),0,
      f"At planting: first third of the nitrogen ({r1(third)} kg N/ha) minus the N already in the DAP.",csrc))
    F.append(("Sugarcane",1,fert,"Urea (46% N)",r1(third/UREA_N),30,
      f"In April: second third of the nitrogen ({r1(third)} kg N/ha).",csrc))
    F.append(("Sugarcane",2,fert,"Urea (46% N)",r1(third/UREA_N),60,
      f"In May: last third of the nitrogen ({r1(third)} kg N/ha).",csrc))

# ------------------------------------------------------------------ settings
SET = [
 ("significant_rain_mm","10","Forecast rain (mm) in the look-ahead window at or above which irrigation may be postponed, if soil moisture is still above the stage minimum. Prototype default."),
 ("rain_forecast_hours","24","How many hours of forecast are checked for rain."),
 ("postpone_hours","24","How long a postponed irrigation waits before the field is evaluated again."),
 ("reading_interval_s","60","How often (seconds) the ESP32 sends readings and asks for commands."),
 ("device_offline_after_s","300","A device is shown as offline if nothing is received for this many seconds."),
 ("max_pump_run_s","300","Safety limit: longest single pump run in seconds."),
 ("sensor_margin_raw","200","A soil reading this far outside the field's dry/wet calibration values is marked invalid."),
 ("weather_refresh_min","60","How often (minutes) weather data is refreshed."),
 ("fertilizer_reminder_days_before","2","How many days before the due date a fertilizer reminder is raised."),
]

out = textwrap.dedent('''\
    """Reference data, Pakistan first. Generated by tools/build_seed.py - see each row's source."""
    from django.db import migrations

    CROPS = {crops}

    STAGES = {stages}

    IRRIGATION_RULES = {rules}

    FERTILIZER_RULES = {ferts}

    SETTINGS = {settings}


    def load(apps, schema_editor):
        Crop = apps.get_model("irrigation", "Crop")
        GrowthStage = apps.get_model("irrigation", "GrowthStage")
        IrrigationRule = apps.get_model("irrigation", "IrrigationRule")
        FertilizerRule = apps.get_model("irrigation", "FertilizerRule")
        SystemSetting = apps.get_model("irrigation", "SystemSetting")
        crops = {{c["name"]: Crop.objects.create(**c) for c in CROPS}}
        stages = {{}}
        for crop, order, name, start, end, source in STAGES:
            stages[(crop, order)] = GrowthStage.objects.create(
                crop=crops[crop], stage_order=order, name=name, start_day=start, end_day=end, source=source)
        for crop, order, allowed, trig, mn, tgt, interval, mm, source in IRRIGATION_RULES:
            IrrigationRule.objects.create(
                growth_stage=stages[(crop, order)], irrigation_allowed=allowed, moisture_trigger_pct=trig,
                moisture_min_pct=mn, moisture_target_pct=tgt, interval_days=interval, water_mm=mm, source=source)
        for crop, order, fert, name, rate, day, instructions, source in FERTILIZER_RULES:
            FertilizerRule.objects.create(
                growth_stage=stages[(crop, order)], soil_fertility=fert, fertilizer_name=name,
                rate_kg_per_ha=rate, apply_on_day=day, instructions=instructions, source=source)
        for name, value, description in SETTINGS:
            SystemSetting.objects.create(name=name, value=value, description=description)


    def unload(apps, schema_editor):
        for model in ("FertilizerRule", "IrrigationRule", "GrowthStage", "Crop", "SystemSetting"):
            apps.get_model("irrigation", model).objects.all().delete()


    class Migration(migrations.Migration):
        dependencies = [("irrigation", "0001_initial")]
        operations = [migrations.RunPython(load, unload)]
    ''')
fmt = lambda o: pprint.pformat(o, width=110, sort_dicts=False)
rules = [(c,o,v["allowed"],v["trig"],v["mn"],v["tgt"],v["iv"],v["mm"],v["src"]) for (c,o),v in R.items()]
open("irrigation/migrations/0002_reference_data.py","w").write(
    out.format(crops=fmt(crops), stages=fmt(S), rules=fmt(rules), ferts=fmt(F), settings=fmt(SET)))
print(len(crops), "crops", len(S), "stages", len(rules), "irrigation rules", len(F), "fertilizer rules", len(SET), "settings")
for f in F: print(f[0], f[1], f[2], f[3], f[4], f[5])

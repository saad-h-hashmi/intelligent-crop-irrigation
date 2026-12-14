-- =====================================================================
--  OPTIONAL demo data for crop_irrigation  (run AFTER crop_irrigation.sql)
--
--  Adds one test farmer, one ESP32 device and three fields (one per
--  sensor/pump channel) so the dashboard and API have something to show.
--  No sensor readings or weather rows are added: those will come from the
--  real ESP32 and the weather API.
--
--  Login:  username demo_farmer   password demo12345
--  Device API key: 4dd698020e7d563b673bc0c32ad15bb6
--
--  Planting dates are set relative to the day you run this file, so every
--  field is always in an active growth stage when you test.
--  Field areas (0.05 m2) and pump flows (20 mL/s) are placeholders: change
--  them to your real pot areas and the flow you measure in the pump test.  Run this file only once (running it twice gives a
--  "Duplicate entry" error, which does no harm).
-- =====================================================================
USE crop_irrigation;

START TRANSACTION;

INSERT INTO auth_user (password, last_login, is_superuser, username, first_name, last_name,
                       email, is_staff, is_active, date_joined)
VALUES ('pbkdf2_sha256$1000000$IGdSlBz3iQJjg4hmeywMB7$d2OmzKDwBcKRwb3rdHudXK+AB2PFff0rhRg9dkrvWgE=',
        NULL, 0, 'demo_farmer', 'Demo', 'Farmer', '', 0, 1, UTC_TIMESTAMP());
SET @farmer := LAST_INSERT_ID();

INSERT INTO farmer_profile (user_id, phone, location_name, latitude, longitude)
VALUES (@farmer, '', 'Lahore, Punjab', 31.520400, 74.358700);

INSERT INTO device (owner_id, name, api_key, last_seen_at, reservoir_empty_cm, reservoir_full_cm,
                    reservoir_capacity_l, low_level_pct, critical_level_pct, created_at)
VALUES (@farmer, 'ESP32 prototype', '4dd698020e7d563b673bc0c32ad15bb6', NULL, NULL, NULL, NULL, 25, 10, UTC_TIMESTAMP());
SET @device := LAST_INSERT_ID();

INSERT INTO field (owner_id, name, crop_id, planting_date, area_m2, soil_type, soil_fertility,
                   device_id, channel, soil_raw_dry, soil_raw_wet, pump_flow_ml_s, is_active, created_at)
VALUES
 (@farmer, 'Field 1 - Wheat',     (SELECT id FROM crop WHERE name = 'Wheat'),
  CURDATE() - INTERVAL 30 DAY, 0.05, 'loam', 'medium', @device, 1, NULL, NULL, 20.00, 1, UTC_TIMESTAMP()),
 (@farmer, 'Field 2 - Rice',      (SELECT id FROM crop WHERE name = 'Rice (Basmati)'),
  CURDATE() - INTERVAL 40 DAY, 0.05, 'clay_loam', 'medium', @device, 2, NULL, NULL, 20.00, 1, UTC_TIMESTAMP()),
 (@farmer, 'Field 3 - Sugarcane', (SELECT id FROM crop WHERE name = 'Sugarcane'),
  CURDATE() - INTERVAL 80 DAY, 0.05, 'loam', 'medium', @device, 3, NULL, NULL, 20.00, 1, UTC_TIMESTAMP());

INSERT INTO irrigation_schedule (field_id, next_due_at, postponed_until, updated_at)
SELECT id, NULL, NULL, UTC_TIMESTAMP() FROM field WHERE owner_id = @farmer;

COMMIT;

-- Check: each field with its current stage and irrigation rule
SELECT field_name, crop, days_since_planting, current_stage, moisture_trigger_pct, interval_days, water_per_irrigation_l
FROM v_field_current_stage WHERE owner = 'demo_farmer';

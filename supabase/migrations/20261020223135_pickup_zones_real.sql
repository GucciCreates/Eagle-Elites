-- Align pickup_zones with the zones actually served (as listed on the home
-- page). Old Islamabad sectors are deactivated, not deleted. B-17 and D-17
-- are served and renamed to their full names. Idempotent.
UPDATE public.pickup_zones SET name = 'B-17 MultiGardens' WHERE name = 'B-17'
  AND NOT EXISTS (SELECT 1 FROM public.pickup_zones WHERE name = 'B-17 MultiGardens');
UPDATE public.pickup_zones SET name = 'D-17 Society' WHERE name = 'D-17'
  AND NOT EXISTS (SELECT 1 FROM public.pickup_zones WHERE name = 'D-17 Society');

INSERT INTO public.pickup_zones (name, sort_order, active) VALUES
  ('Hassan Abdal', 10, TRUE),
  ('Wah Cantt (Br1–Br3)', 20, TRUE),
  ('Gudwal / 26 Area', 30, TRUE),
  ('Kohistan Enclave', 40, TRUE),
  ('Wah Model Town', 50, TRUE),
  ('New City Phase-II', 60, TRUE),
  ('GT Road / Taxila', 70, TRUE),
  ('B-17 MultiGardens', 80, TRUE),
  ('D-17 Society', 90, TRUE),
  ('E-16 / Tarnol / G-15', 100, TRUE)
ON CONFLICT (name) DO UPDATE SET sort_order = EXCLUDED.sort_order, active = TRUE;

UPDATE public.pickup_zones SET active = FALSE
WHERE name NOT IN ('Hassan Abdal', 'Wah Cantt (Br1–Br3)', 'Gudwal / 26 Area',
  'Kohistan Enclave', 'Wah Model Town', 'New City Phase-II', 'GT Road / Taxila',
  'B-17 MultiGardens', 'D-17 Society', 'E-16 / Tarnol / G-15');

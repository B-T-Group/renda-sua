-- Revert whole-city targeting columns; any city-targeted rows fall back to 10 km area.
ALTER TABLE public.business_boosts DROP CONSTRAINT IF EXISTS business_boosts_target_fields_consistent;
ALTER TABLE public.business_boosts DROP CONSTRAINT IF EXISTS business_boosts_target_country_check;
ALTER TABLE public.business_boosts DROP CONSTRAINT IF EXISTS business_boosts_target_city_check;
ALTER TABLE public.business_boosts DROP CONSTRAINT IF EXISTS business_boosts_target_mode_check;
UPDATE public.business_boosts SET target_radius_km = 10 WHERE target_radius_km IS NULL;
ALTER TABLE public.business_boosts
  DROP CONSTRAINT IF EXISTS business_boosts_target_radius_km_check;
ALTER TABLE public.business_boosts
  ALTER COLUMN target_radius_km SET NOT NULL;
ALTER TABLE public.business_boosts
  ADD CONSTRAINT business_boosts_target_radius_km_check
  CHECK (target_radius_km BETWEEN 1 AND 80);
ALTER TABLE public.business_boosts
  DROP COLUMN IF EXISTS target_country,
  DROP COLUMN IF EXISTS target_city,
  DROP COLUMN IF EXISTS target_mode;

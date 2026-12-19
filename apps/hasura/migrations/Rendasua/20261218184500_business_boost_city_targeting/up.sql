-- Boost whole-city targeting (Samuel, 2026-12-18): allow targeting either an area around the store
-- (target_mode = 'area', target_radius_km 1-80) or a whole city in the merchant's country
-- (target_mode = 'city', target_city + target_country, target_radius_km NULL).
ALTER TABLE public.business_boosts
  ADD COLUMN IF NOT EXISTS target_mode text NOT NULL DEFAULT 'area',
  ADD COLUMN IF NOT EXISTS target_city text NULL,
  ADD COLUMN IF NOT EXISTS target_country text NULL;

ALTER TABLE public.business_boosts
  ALTER COLUMN target_radius_km DROP NOT NULL;

ALTER TABLE public.business_boosts
  DROP CONSTRAINT IF EXISTS business_boosts_target_radius_km_check;
ALTER TABLE public.business_boosts
  ADD CONSTRAINT business_boosts_target_radius_km_check
  CHECK (target_radius_km IS NULL OR target_radius_km BETWEEN 1 AND 80);

ALTER TABLE public.business_boosts
  DROP CONSTRAINT IF EXISTS business_boosts_target_mode_check;
ALTER TABLE public.business_boosts
  ADD CONSTRAINT business_boosts_target_mode_check
  CHECK (target_mode IN ('area', 'city'));

ALTER TABLE public.business_boosts
  DROP CONSTRAINT IF EXISTS business_boosts_target_city_check;
ALTER TABLE public.business_boosts
  ADD CONSTRAINT business_boosts_target_city_check
  CHECK (target_city IS NULL OR (char_length(btrim(target_city)) > 0 AND char_length(target_city) <= 120));

ALTER TABLE public.business_boosts
  DROP CONSTRAINT IF EXISTS business_boosts_target_country_check;
ALTER TABLE public.business_boosts
  ADD CONSTRAINT business_boosts_target_country_check
  CHECK (target_country IS NULL OR target_country ~ '^[A-Z]{2}$');

ALTER TABLE public.business_boosts
  DROP CONSTRAINT IF EXISTS business_boosts_target_fields_consistent;
ALTER TABLE public.business_boosts
  ADD CONSTRAINT business_boosts_target_fields_consistent
  CHECK (
    (target_mode = 'area' AND target_radius_km IS NOT NULL AND target_city IS NULL AND target_country IS NULL)
    OR
    (target_mode = 'city' AND target_city IS NOT NULL AND target_country IS NOT NULL AND target_radius_km IS NULL)
  );

COMMENT ON COLUMN public.business_boosts.target_mode IS 'Location targeting mode: area (radius around store) or city (whole city in merchant country)';
COMMENT ON COLUMN public.business_boosts.target_city IS 'Targeted city name when target_mode = city (null in area mode)';
COMMENT ON COLUMN public.business_boosts.target_country IS 'ISO-2 country code of target_city when target_mode = city (null in area mode)';

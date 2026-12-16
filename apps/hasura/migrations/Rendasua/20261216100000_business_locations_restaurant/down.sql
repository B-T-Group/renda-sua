SET LOCAL lock_timeout = '5s';

DROP INDEX IF EXISTS public.business_locations_is_restaurant_idx;

ALTER TABLE public.business_locations
  DROP CONSTRAINT IF EXISTS business_locations_cuisine_label_length;

ALTER TABLE public.business_locations
  DROP COLUMN IF EXISTS cuisine_label,
  DROP COLUMN IF EXISTS is_restaurant;

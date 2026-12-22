DROP INDEX IF EXISTS public.idx_business_locations_pause_expiry;

ALTER TABLE public.business_locations
  DROP COLUMN IF EXISTS paused_until,
  DROP COLUMN IF EXISTS accepting_orders;

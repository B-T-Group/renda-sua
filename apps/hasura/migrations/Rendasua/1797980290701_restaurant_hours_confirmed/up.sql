-- Restaurant locations must confirm operating hours before taking orders.
-- Existing restaurants already have saved hours (including the platform default),
-- so they stay confirmed. New restaurants, and locations later marked as
-- restaurants, start unconfirmed until the owner saves hours.

ALTER TABLE public.business_locations
  ADD COLUMN IF NOT EXISTS hours_confirmed boolean NOT NULL DEFAULT false;

UPDATE public.business_locations
SET hours_confirmed = true
WHERE is_restaurant IS TRUE;

COMMENT ON COLUMN public.business_locations.hours_confirmed IS
  'True after a restaurant owner saves or confirms operating hours. Existing restaurants were confirmed when this column was added. New restaurants stay false until hours are saved.';

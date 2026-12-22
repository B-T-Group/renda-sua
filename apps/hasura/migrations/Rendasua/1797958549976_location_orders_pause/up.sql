-- Per-location pause, independent of the business-wide accepting_orders switch.
ALTER TABLE public.business_locations
  ADD COLUMN IF NOT EXISTS accepting_orders boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS paused_until timestamptz NULL;

COMMENT ON COLUMN public.business_locations.accepting_orders IS
  'When false, this location is not accepting new orders. Existing orders stay open.';
COMMENT ON COLUMN public.business_locations.paused_until IS
  'Optional expiry for a location pause. Null means paused until manually resumed.';

CREATE INDEX IF NOT EXISTS idx_business_locations_pause_expiry
  ON public.business_locations (paused_until)
  WHERE accepting_orders = false AND paused_until IS NOT NULL;

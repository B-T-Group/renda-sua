-- Merchant online presence / last active.
-- Side table so frequent writes stay off businesses / business_locations
-- (updated_at and catalog_dirty_update triggers) and the raw timestamp stays
-- away from publicly readable rows. Only the latest value per scope is kept.

CREATE TABLE IF NOT EXISTS public.merchant_presence (
  scope_id UUID PRIMARY KEY,
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  business_location_id UUID NULL REFERENCES public.business_locations(id) ON DELETE CASCADE,
  last_active_at TIMESTAMPTZ NULL,
  hidden BOOLEAN NOT NULL DEFAULT false,
  CONSTRAINT merchant_presence_scope_chk CHECK (scope_id = COALESCE(business_location_id, business_id)),
  CONSTRAINT merchant_presence_hidden_chk CHECK (NOT hidden OR business_location_id IS NULL)
);

COMMENT ON TABLE public.merchant_presence IS
  'Latest merchant activity per scope. A row with business_location_id NULL covers every location of the business (owner); other rows cover one location (staff, till phone). Backend-only: buyers only ever get a coarse bucket.';
COMMENT ON COLUMN public.merchant_presence.hidden IS
  'Owner opted out of showing activity to customers. Only set on the business-wide row.';

CREATE INDEX IF NOT EXISTS merchant_presence_business_idx
  ON public.merchant_presence (business_id);
CREATE INDEX IF NOT EXISTS merchant_presence_location_idx
  ON public.merchant_presence (business_location_id)
  WHERE business_location_id IS NOT NULL;

-- Keep no activity for a business that opted out, and never move a timestamp backwards.
CREATE OR REPLACE FUNCTION public.merchant_presence_guard() RETURNS trigger AS $$
BEGIN
  IF NEW.hidden THEN
    NEW.last_active_at := NULL;
  ELSIF NEW.business_location_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.merchant_presence p
    WHERE p.scope_id = NEW.business_id AND p.hidden
  ) THEN
    RETURN NULL;
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.business_id = OLD.business_id
     AND NEW.last_active_at < OLD.last_active_at THEN
    NEW.last_active_at := OLD.last_active_at;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS merchant_presence_guard ON public.merchant_presence;
CREATE TRIGGER merchant_presence_guard
  BEFORE INSERT OR UPDATE ON public.merchant_presence
  FOR EACH ROW EXECUTE FUNCTION public.merchant_presence_guard();

CREATE OR REPLACE FUNCTION public.merchant_presence_clear_locations() RETURNS trigger AS $$
BEGIN
  DELETE FROM public.merchant_presence
  WHERE business_id = NEW.business_id AND business_location_id IS NOT NULL;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS merchant_presence_clear_locations ON public.merchant_presence;
CREATE TRIGGER merchant_presence_clear_locations
  AFTER INSERT OR UPDATE OF hidden ON public.merchant_presence
  FOR EACH ROW WHEN (NEW.hidden)
  EXECUTE FUNCTION public.merchant_presence_clear_locations();

-- Configurable inactivity threshold for the "may take longer" note.
INSERT INTO public.application_configurations (
  config_key, config_name, description, data_type, number_value,
  min_value, max_value, country_code, status, version, tags
)
SELECT
  'merchant_presence_delay_note_days',
  'Merchant inactivity days before delay note',
  'Days of merchant inactivity after which buyers see a note on the store page and at checkout saying order confirmation may take longer. Display only; never blocks ordering.',
  'number', 3, 1, 90, NULL, 'active', 1,
  ARRAY['orders', 'merchant_presence']
WHERE NOT EXISTS (
  SELECT 1 FROM public.application_configurations
  WHERE config_key = 'merchant_presence_delay_note_days' AND country_code IS NULL
);

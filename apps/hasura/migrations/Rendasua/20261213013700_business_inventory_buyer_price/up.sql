-- Buyer price column for browse price filters (client sees merchant price + commission).
--
-- business_inventory.buyer_price = public.business_inventory_client_price(row): the same value
-- as the Hasura computed field client_price and the inventory API's client_price (merchant
-- price + commission, anchored to the legacy buyer price for migrated rows). It is stored so
-- the browse min_price / max_price filter is a plain indexed range scan instead of a per-row
-- function call that reads businesses, locations, addresses and items.
--
-- Kept in sync by triggers:
--   * the row itself: BEFORE INSERT / UPDATE OF selling_price, item_id, business_location_id,
--     legacy_client_price, legacy_commission_bps (fires after the legacy-anchor clearing trigger);
--   * the commission rate inputs: businesses.account_type, business_locations (business, active,
--     primary, address), addresses.country, business_addresses, items.currency.
-- If the commission formula or the rate table in rendasua_item_commission_bps() ever changes,
-- run SELECT public.rendasua_refresh_buyer_prices(); in the same migration.
--
-- Additive. A refresh only changes buyer_price (updated_at is preserved).
SET LOCAL lock_timeout = '5s';

ALTER TABLE public.business_inventory
  ADD COLUMN IF NOT EXISTS buyer_price numeric(12, 2);

COMMENT ON COLUMN public.business_inventory.buyer_price IS
  'Stored buyer price = business_inventory_client_price(row): selling_price (merchant price) + Rendasua commission, legacy-anchored. Maintained by triggers; used by the browse price filter. Do not write.';

CREATE OR REPLACE FUNCTION public.rendasua_set_inventory_buyer_price()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.buyer_price := public.business_inventory_client_price(NEW);
  RETURN NEW;
END;
$$;

-- A rate-driven refresh must not look like an edit of the listing (updated_at feeds recency
-- sorting and caches): the refresh sets a transaction-local flag and this trigger restores it.
CREATE OR REPLACE FUNCTION public.rendasua_keep_inventory_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF current_setting('rendasua.buyer_price_refresh', true) = 'on' THEN
    NEW.updated_at := OLD.updated_at;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_business_inventory_set_buyer_price ON public.business_inventory;
CREATE TRIGGER trg_business_inventory_set_buyer_price
  BEFORE INSERT OR UPDATE OF selling_price, item_id, business_location_id, legacy_client_price, legacy_commission_bps
  ON public.business_inventory
  FOR EACH ROW EXECUTE FUNCTION public.rendasua_set_inventory_buyer_price();

DROP TRIGGER IF EXISTS trg_business_inventory_zz_keep_updated_at ON public.business_inventory;
CREATE TRIGGER trg_business_inventory_zz_keep_updated_at
  BEFORE UPDATE OF buyer_price ON public.business_inventory
  FOR EACH ROW EXECUTE FUNCTION public.rendasua_keep_inventory_updated_at();

-- Recompute buyer_price for one business, one item, or (no args) every listing.
CREATE OR REPLACE FUNCTION public.rendasua_refresh_buyer_prices(
  p_business_id uuid DEFAULT NULL,
  p_item_id uuid DEFAULT NULL
)
RETURNS integer
LANGUAGE plpgsql
AS $$
DECLARE
  v_rows integer;
BEGIN
  PERFORM set_config('rendasua.buyer_price_refresh', 'on', true);
  UPDATE public.business_inventory bi
  SET buyer_price = public.business_inventory_client_price(bi)
  WHERE (p_item_id IS NULL OR bi.item_id = p_item_id)
    AND (
      p_business_id IS NULL
      OR bi.business_location_id IN (
        SELECT bl.id FROM public.business_locations bl WHERE bl.business_id = p_business_id
      )
    )
    AND bi.buyer_price IS DISTINCT FROM public.business_inventory_client_price(bi);
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  PERFORM set_config('rendasua.buyer_price_refresh', 'off', true);
  RETURN v_rows;
END;
$$;

-- Rate inputs: any change that can move a business's commission rate refreshes its listings.
CREATE OR REPLACE FUNCTION public.rendasua_refresh_buyer_prices_for_business()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  PERFORM public.rendasua_refresh_buyer_prices(NEW.id);
  RETURN NULL;
END;
$$;

-- For tables with a business_id column (business_locations, business_addresses).
CREATE OR REPLACE FUNCTION public.rendasua_refresh_buyer_prices_for_business_fk()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    PERFORM public.rendasua_refresh_buyer_prices(NEW.business_id);
  END IF;
  IF TG_OP = 'DELETE' OR (TG_OP = 'UPDATE' AND OLD.business_id IS DISTINCT FROM NEW.business_id) THEN
    PERFORM public.rendasua_refresh_buyer_prices(OLD.business_id);
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.rendasua_refresh_buyer_prices_for_address()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_business uuid;
BEGIN
  FOR v_business IN
    SELECT bl.business_id FROM public.business_locations bl WHERE bl.address_id = NEW.id
    UNION
    SELECT ba.business_id FROM public.business_addresses ba WHERE ba.address_id = NEW.id
  LOOP
    PERFORM public.rendasua_refresh_buyer_prices(v_business);
  END LOOP;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.rendasua_refresh_buyer_prices_for_item()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  PERFORM public.rendasua_refresh_buyer_prices(NULL, NEW.id);
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_businesses_refresh_buyer_prices ON public.businesses;
CREATE TRIGGER trg_businesses_refresh_buyer_prices
  AFTER UPDATE OF account_type ON public.businesses
  FOR EACH ROW WHEN (OLD.account_type IS DISTINCT FROM NEW.account_type)
  EXECUTE FUNCTION public.rendasua_refresh_buyer_prices_for_business();

DROP TRIGGER IF EXISTS trg_business_locations_refresh_buyer_prices ON public.business_locations;
CREATE TRIGGER trg_business_locations_refresh_buyer_prices
  AFTER INSERT OR DELETE OR UPDATE OF business_id, is_active, is_primary, address_id ON public.business_locations
  FOR EACH ROW EXECUTE FUNCTION public.rendasua_refresh_buyer_prices_for_business_fk();

DROP TRIGGER IF EXISTS trg_business_addresses_refresh_buyer_prices ON public.business_addresses;
CREATE TRIGGER trg_business_addresses_refresh_buyer_prices
  AFTER INSERT OR DELETE OR UPDATE OF business_id, address_id ON public.business_addresses
  FOR EACH ROW EXECUTE FUNCTION public.rendasua_refresh_buyer_prices_for_business_fk();

DROP TRIGGER IF EXISTS trg_addresses_refresh_buyer_prices ON public.addresses;
CREATE TRIGGER trg_addresses_refresh_buyer_prices
  AFTER UPDATE OF country ON public.addresses
  FOR EACH ROW WHEN (OLD.country IS DISTINCT FROM NEW.country)
  EXECUTE FUNCTION public.rendasua_refresh_buyer_prices_for_address();

DROP TRIGGER IF EXISTS trg_items_refresh_buyer_prices ON public.items;
CREATE TRIGGER trg_items_refresh_buyer_prices
  AFTER UPDATE OF currency ON public.items
  FOR EACH ROW WHEN (OLD.currency IS DISTINCT FROM NEW.currency)
  EXECUTE FUNCTION public.rendasua_refresh_buyer_prices_for_item();

-- Backfill every existing listing.
DO $$
DECLARE
  v_rows integer;
BEGIN
  v_rows := public.rendasua_refresh_buyer_prices();
  RAISE NOTICE 'buyer_price backfilled for % listings', v_rows;
END;
$$;

-- Browse filter: active listings by buyer price (min_price / max_price).
CREATE INDEX IF NOT EXISTS idx_business_inventory_buyer_price
  ON public.business_inventory (buyer_price)
  WHERE is_active = true;

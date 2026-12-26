-- Dual commission pricing models per business location (Samuel, 2026-12-26):
--   * 'added_to_price' (default): stored selling_price is the merchant net price; Rendasua
--     adds its commission on top for the buyer price (existing behavior).
--   * 'included_in_price': stored selling_price is the buyer price; Rendasua deducts its
--     commission directly from selling_price at checkout (merchant_net = listed - commission).
--
-- Orders snapshot commission_pricing_mode at checkout (staying on pricing_version = 2) so
-- switching a location's mode never rewrites historical orders.
--
-- Idempotent.
SET LOCAL lock_timeout = '5s';

-- 1. Add commission_pricing_mode to business_locations (default 'added_to_price').
ALTER TABLE public.business_locations
  ADD COLUMN IF NOT EXISTS commission_pricing_mode text NOT NULL DEFAULT 'added_to_price';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'business_locations_commission_pricing_mode_check'
      AND conrelid = 'public.business_locations'::regclass
  ) THEN
    ALTER TABLE public.business_locations
      ADD CONSTRAINT business_locations_commission_pricing_mode_check
      CHECK (commission_pricing_mode IN ('added_to_price', 'included_in_price'));
  END IF;
END;
$$;

COMMENT ON COLUMN public.business_locations.commission_pricing_mode IS
  'How Rendasua item commission is priced for this location: added_to_price (default, buyer pays listed + commission) or included_in_price (buyer pays listed; commission deducted from merchant payout).';

-- 2. Add commission_pricing_mode snapshot column to orders (default 'added_to_price').
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS commission_pricing_mode text NOT NULL DEFAULT 'added_to_price';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'orders_commission_pricing_mode_check'
      AND conrelid = 'public.orders'::regclass
  ) THEN
    ALTER TABLE public.orders
      ADD CONSTRAINT orders_commission_pricing_mode_check
      CHECK (commission_pricing_mode IN ('added_to_price', 'included_in_price'));
  END IF;
END;
$$;

COMMENT ON COLUMN public.orders.commission_pricing_mode IS
  'Snapshot of business_locations.commission_pricing_mode at order creation (added_to_price | included_in_price).';

-- 3. Update business_inventory_client_price() so included_in_price sets buyer_price = selling_price
--    while added_to_price preserves the exact existing anchored markup math.
CREATE OR REPLACE FUNCTION public.business_inventory_client_price(
  business_inventory_row public.business_inventory
)
RETURNS numeric
LANGUAGE sql
STABLE
AS $$
  SELECT CASE
    WHEN coalesce(
      (SELECT bl.commission_pricing_mode
         FROM public.business_locations bl
        WHERE bl.id = business_inventory_row.business_location_id),
      'added_to_price'
    ) = 'included_in_price'
      THEN business_inventory_row.selling_price
    ELSE public.rendasua_anchored_client_price(
      business_inventory_row.selling_price,
      public.business_inventory_commission_bps(business_inventory_row),
      (SELECT i.currency FROM public.items i WHERE i.id = business_inventory_row.item_id),
      business_inventory_row.legacy_client_price,
      business_inventory_row.legacy_commission_bps
    )
  END;
$$;

COMMENT ON FUNCTION public.business_inventory_client_price(public.business_inventory) IS
  'Buyer price for a business_inventory row: selling_price when location commission_pricing_mode = included_in_price, else selling_price + Rendasua commission (legacy-anchored).';

-- 4. Refresh buyer_price ONLY for the affected location when commission_pricing_mode changes,
--    preserving business_inventory.updated_at via the rendasua.buyer_price_refresh flag.
CREATE OR REPLACE FUNCTION public.rendasua_refresh_buyer_prices_for_location()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  PERFORM set_config('rendasua.buyer_price_refresh', 'on', true);
  UPDATE public.business_inventory bi
  SET buyer_price = public.business_inventory_client_price(bi)
  WHERE bi.business_location_id = NEW.id
    AND bi.buyer_price IS DISTINCT FROM public.business_inventory_client_price(bi);
  PERFORM set_config('rendasua.buyer_price_refresh', 'off', true);
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_business_locations_refresh_buyer_prices_mode ON public.business_locations;
CREATE TRIGGER trg_business_locations_refresh_buyer_prices_mode
  AFTER UPDATE OF commission_pricing_mode
  ON public.business_locations
  FOR EACH ROW
  WHEN (OLD.commission_pricing_mode IS DISTINCT FROM NEW.commission_pricing_mode)
  EXECUTE FUNCTION public.rendasua_refresh_buyer_prices_for_location();

SET LOCAL lock_timeout = '5s';

DROP TRIGGER IF EXISTS trg_business_locations_refresh_buyer_prices_mode ON public.business_locations;
DROP FUNCTION IF EXISTS public.rendasua_refresh_buyer_prices_for_location();

CREATE OR REPLACE FUNCTION public.business_inventory_client_price(
  business_inventory_row public.business_inventory
)
RETURNS numeric
LANGUAGE sql
STABLE
AS $$
  SELECT public.rendasua_anchored_client_price(
    business_inventory_row.selling_price,
    public.business_inventory_commission_bps(business_inventory_row),
    (SELECT i.currency FROM public.items i WHERE i.id = business_inventory_row.item_id),
    business_inventory_row.legacy_client_price,
    business_inventory_row.legacy_commission_bps
  );
$$;

ALTER TABLE public.orders
  DROP CONSTRAINT IF EXISTS orders_commission_pricing_mode_check;
ALTER TABLE public.orders
  DROP COLUMN IF EXISTS commission_pricing_mode;

ALTER TABLE public.business_locations
  DROP CONSTRAINT IF EXISTS business_locations_commission_pricing_mode_check;
ALTER TABLE public.business_locations
  DROP COLUMN IF EXISTS commission_pricing_mode;

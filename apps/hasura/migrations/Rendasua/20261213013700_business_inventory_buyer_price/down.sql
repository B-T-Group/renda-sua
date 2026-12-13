-- Remove the stored buyer price and everything that maintains it.
SET LOCAL lock_timeout = '5s';

DROP INDEX IF EXISTS public.idx_business_inventory_buyer_price;

DROP TRIGGER IF EXISTS trg_items_refresh_buyer_prices ON public.items;
DROP TRIGGER IF EXISTS trg_addresses_refresh_buyer_prices ON public.addresses;
DROP TRIGGER IF EXISTS trg_business_addresses_refresh_buyer_prices ON public.business_addresses;
DROP TRIGGER IF EXISTS trg_business_locations_refresh_buyer_prices ON public.business_locations;
DROP TRIGGER IF EXISTS trg_businesses_refresh_buyer_prices ON public.businesses;
DROP TRIGGER IF EXISTS trg_business_inventory_zz_keep_updated_at ON public.business_inventory;
DROP TRIGGER IF EXISTS trg_business_inventory_set_buyer_price ON public.business_inventory;

DROP FUNCTION IF EXISTS public.rendasua_refresh_buyer_prices_for_item();
DROP FUNCTION IF EXISTS public.rendasua_refresh_buyer_prices_for_address();
DROP FUNCTION IF EXISTS public.rendasua_refresh_buyer_prices_for_business_fk();
DROP FUNCTION IF EXISTS public.rendasua_refresh_buyer_prices_for_business();
DROP FUNCTION IF EXISTS public.rendasua_refresh_buyer_prices(uuid, uuid);
DROP FUNCTION IF EXISTS public.rendasua_keep_inventory_updated_at();
DROP FUNCTION IF EXISTS public.rendasua_set_inventory_buyer_price();

ALTER TABLE public.business_inventory DROP COLUMN IF EXISTS buyer_price;

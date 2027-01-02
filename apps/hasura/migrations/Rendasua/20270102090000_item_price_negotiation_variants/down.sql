SET LOCAL lock_timeout = '5s';
DROP TRIGGER IF EXISTS item_negotiated_price_record_variant ON public.item_negotiated_prices;
DROP TRIGGER IF EXISTS item_price_offer_record_variant ON public.item_price_offers;
DROP FUNCTION IF EXISTS public.item_negotiated_price_record_variant();
DROP FUNCTION IF EXISTS public.item_price_offer_record_variant();
ALTER TABLE public.item_negotiated_prices
  DROP COLUMN IF EXISTS item_variant_id,
  DROP COLUMN IF EXISTS negotiated_inventory_id;
ALTER TABLE public.item_price_offers
  DROP COLUMN IF EXISTS item_variant_id,
  DROP COLUMN IF EXISTS negotiated_inventory_id;

-- Bind each offer and accepted reserved price to the exact inventory row and variant.
-- Additive: nullable columns without defaults, no new foreign keys, no table rewrite.
SET LOCAL lock_timeout = '5s';

ALTER TABLE public.item_price_offers
  ADD COLUMN IF NOT EXISTS negotiated_inventory_id UUID NULL,
  ADD COLUMN IF NOT EXISTS item_variant_id UUID NULL;

ALTER TABLE public.item_negotiated_prices
  ADD COLUMN IF NOT EXISTS negotiated_inventory_id UUID NULL,
  ADD COLUMN IF NOT EXISTS item_variant_id UUID NULL;

COMMENT ON COLUMN public.item_price_offers.negotiated_inventory_id IS
  'Inventory row recorded when the offer was made. NULL means the offer is unbound and cannot be used.';
COMMENT ON COLUMN public.item_price_offers.item_variant_id IS
  'Variant recorded when the offer was made. NULL with a recorded negotiated_inventory_id means the base item.';
COMMENT ON COLUMN public.item_negotiated_prices.negotiated_inventory_id IS
  'Inventory row copied from the accepted offer. NULL means the reserved price cannot be used.';
COMMENT ON COLUMN public.item_negotiated_prices.item_variant_id IS
  'Variant copied from the accepted offer. NULL with a recorded negotiated_inventory_id means the base item.';

UPDATE public.item_price_offers o
   SET negotiated_inventory_id = bi.id,
       item_variant_id = bi.item_variant_id
  FROM public.business_inventory bi
 WHERE bi.id = o.business_inventory_id
   AND bi.item_id = o.item_id
   AND o.negotiated_inventory_id IS NULL;

UPDATE public.item_negotiated_prices n
   SET negotiated_inventory_id = o.negotiated_inventory_id,
       item_variant_id = o.item_variant_id
  FROM public.item_price_offers o
 WHERE o.id = n.offer_id
   AND o.negotiated_inventory_id = n.business_inventory_id
   AND n.negotiated_inventory_id IS NULL;

-- Unbound open rows are expired silently; consumed and other historical rows keep their status.
UPDATE public.item_price_offers
   SET status = 'expired',
       decline_reason = 'expired',
       declined_at = NOW(),
       expires_at = LEAST(expires_at, NOW()),
       updated_at = NOW()
 WHERE negotiated_inventory_id IS NULL
   AND status IN ('pending', 'countered');

UPDATE public.item_negotiated_prices
   SET status = 'expired',
       expires_at = LEAST(expires_at, NOW()),
       updated_at = NOW()
 WHERE negotiated_inventory_id IS NULL
   AND status = 'active';

-- Rolling deployment: record the same binding for inserts from the previous backend.
CREATE OR REPLACE FUNCTION public.item_price_offer_record_variant()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.negotiated_inventory_id IS NULL THEN
    SELECT bi.id, bi.item_variant_id
      INTO NEW.negotiated_inventory_id, NEW.item_variant_id
      FROM public.business_inventory bi
     WHERE bi.id = NEW.business_inventory_id
       AND bi.item_id = NEW.item_id;
    IF NEW.negotiated_inventory_id IS NULL AND NEW.status IN ('pending', 'countered') THEN
      NEW.status := 'expired';
      NEW.expires_at := LEAST(NEW.expires_at, NOW());
    END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.item_negotiated_price_record_variant()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.negotiated_inventory_id IS NULL THEN
    SELECT o.negotiated_inventory_id, o.item_variant_id
      INTO NEW.negotiated_inventory_id, NEW.item_variant_id
      FROM public.item_price_offers o
     WHERE o.id = NEW.offer_id
       AND o.negotiated_inventory_id = NEW.business_inventory_id;
    IF NEW.negotiated_inventory_id IS NULL AND NEW.status = 'active' THEN
      NEW.status := 'expired';
      NEW.expires_at := LEAST(NEW.expires_at, NOW());
    END IF;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS item_price_offer_record_variant ON public.item_price_offers;
CREATE TRIGGER item_price_offer_record_variant
  BEFORE INSERT ON public.item_price_offers
  FOR EACH ROW EXECUTE FUNCTION public.item_price_offer_record_variant();

DROP TRIGGER IF EXISTS item_negotiated_price_record_variant ON public.item_negotiated_prices;
CREATE TRIGGER item_negotiated_price_record_variant
  BEFORE INSERT ON public.item_negotiated_prices
  FOR EACH ROW EXECUTE FUNCTION public.item_negotiated_price_record_variant();

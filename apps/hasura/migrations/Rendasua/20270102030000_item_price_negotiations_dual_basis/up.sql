-- Dual-basis pricing columns for item price negotiations:
-- Persist both buyer-basis and merchant-listed-basis amounts per offer & accepted price
-- so neither side sees the other's basis and historical offers never drift if rates change.

ALTER TABLE public.item_price_offers
  ADD COLUMN IF NOT EXISTS merchant_listed_unit_price NUMERIC(12, 2) NULL,
  ADD COLUMN IF NOT EXISTS merchant_amount NUMERIC(12, 2) NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'item_price_offers_merchant_listed_positive'
  ) THEN
    ALTER TABLE public.item_price_offers
      ADD CONSTRAINT item_price_offers_merchant_listed_positive
      CHECK (merchant_listed_unit_price IS NULL OR merchant_listed_unit_price > 0);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'item_price_offers_merchant_amount_positive'
  ) THEN
    ALTER TABLE public.item_price_offers
      ADD CONSTRAINT item_price_offers_merchant_amount_positive
      CHECK (merchant_amount IS NULL OR merchant_amount > 0);
  END IF;
END $$;

ALTER TABLE public.item_negotiated_prices
  ADD COLUMN IF NOT EXISTS merchant_agreed_unit_price NUMERIC(12, 2) NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'item_negotiated_prices_merchant_agreed_positive'
  ) THEN
    ALTER TABLE public.item_negotiated_prices
      ADD CONSTRAINT item_negotiated_prices_merchant_agreed_positive
      CHECK (merchant_agreed_unit_price IS NULL OR merchant_agreed_unit_price > 0);
  END IF;
END $$;

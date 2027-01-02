ALTER TABLE public.item_negotiated_prices
  DROP CONSTRAINT IF EXISTS item_negotiated_prices_merchant_agreed_positive,
  DROP COLUMN IF EXISTS merchant_agreed_unit_price;

ALTER TABLE public.item_price_offers
  DROP CONSTRAINT IF EXISTS item_price_offers_merchant_amount_positive,
  DROP CONSTRAINT IF EXISTS item_price_offers_merchant_listed_positive,
  DROP COLUMN IF EXISTS merchant_amount,
  DROP COLUMN IF EXISTS merchant_listed_unit_price;

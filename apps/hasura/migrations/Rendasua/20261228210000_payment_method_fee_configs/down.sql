ALTER TABLE public.orders
  DROP CONSTRAINT IF EXISTS orders_payment_collection_fee_bearer_check,
  DROP COLUMN IF EXISTS payment_collection_fee_rate_bps,
  DROP COLUMN IF EXISTS payment_collection_fee_bearer,
  DROP COLUMN IF EXISTS payment_collection_fee_amount;

ALTER TABLE public.mobile_payment_transactions
  DROP CONSTRAINT IF EXISTS mobile_payment_transactions_fee_bearer_check,
  DROP CONSTRAINT IF EXISTS mobile_payment_transactions_fee_direction_check,
  DROP COLUMN IF EXISTS net_amount,
  DROP COLUMN IF EXISTS gross_amount,
  DROP COLUMN IF EXISTS fee_amount,
  DROP COLUMN IF EXISTS fee_rate_bps,
  DROP COLUMN IF EXISTS fee_bearer,
  DROP COLUMN IF EXISTS fee_direction,
  DROP COLUMN IF EXISTS payment_fee_config_id;

DROP TABLE IF EXISTS public.payment_method_fee_configs;

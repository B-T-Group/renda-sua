DELETE FROM public.application_configurations
WHERE config_key IN (
  'cash_pickup_noshow_grace_minutes_food',
  'cash_pickup_noshow_grace_minutes_retail',
  'cash_pickup_stale_expire_hours'
) AND country_code IS NULL;

DROP TABLE IF EXISTS public.client_cash_pickup_strikes;

DROP INDEX IF EXISTS public.idx_orders_cash_ready_stale;
DROP INDEX IF EXISTS public.idx_orders_client_cash_completed;
DROP INDEX IF EXISTS public.idx_orders_client_cash_open;

ALTER TABLE public.orders
  DROP COLUMN IF EXISTS cash_collected_by_user_id,
  DROP COLUMN IF EXISTS cash_collected_at;

ALTER TABLE public.business_locations
  DROP CONSTRAINT IF EXISTS business_locations_max_cash_order_amount_positive,
  DROP COLUMN IF EXISTS max_cash_order_amount,
  DROP COLUMN IF EXISTS allow_cash_at_pickup;

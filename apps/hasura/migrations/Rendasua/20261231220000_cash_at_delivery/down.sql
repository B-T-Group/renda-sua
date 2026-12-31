-- Rollback Cash at Delivery schema additions.
DELETE FROM public.application_configurations
WHERE config_key IN (
  'agent_cash_owed_limit_xaf',
  'agent_cash_owed_limit_cad',
  'agent_cash_owed_limit_usd',
  'agent_cash_owed_limit_cdf',
  'agent_cash_owed_limit'
) AND country_code IS NULL;

DROP TRIGGER IF EXISTS trg_agent_cash_ledger_balance ON public.agent_cash_ledger;
DROP FUNCTION IF EXISTS public.apply_agent_cash_ledger_entry();
DROP TABLE IF EXISTS public.agent_cash_ledger;
DROP TABLE IF EXISTS public.agent_cash_balances;

DROP INDEX IF EXISTS public.idx_orders_agent_cash_delivery_active;
DROP INDEX IF EXISTS public.idx_orders_client_cash_delivery_completed;
DROP INDEX IF EXISTS public.idx_orders_client_cash_delivery_open;

ALTER TABLE public.orders
  DROP COLUMN IF EXISTS merchant_cash_amount,
  DROP COLUMN IF EXISTS merchant_cash_received_by_user_id,
  DROP COLUMN IF EXISTS merchant_cash_received_at,
  DROP COLUMN IF EXISTS merchant_cash_paid_by_user_id,
  DROP COLUMN IF EXISTS merchant_cash_paid_at;

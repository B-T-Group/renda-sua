-- Rollback deferred Pay Now + Delivery payment timing migration.
DELETE FROM public.message_types
WHERE id IN ('DELIVERY_AGENT_ASSIGNED', 'ORDER_SWITCHED_TO_PICKUP');

DELETE FROM public.application_configurations
WHERE config_key IN (
  'pay_after_agent_assigned_window_minutes',
  'pay_after_agent_assigned_max_misses'
) AND country_code IS NULL;

DROP INDEX IF EXISTS public.idx_orders_pay_after_agent_unpaid_sweep;
DROP INDEX IF EXISTS public.idx_orders_client_pay_after_agent_unpaid_cancel;

ALTER TABLE public.orders
  DROP COLUMN IF EXISTS payment_requested_at,
  DROP COLUMN IF EXISTS pay_after_agent_assigned;

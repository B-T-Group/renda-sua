-- Deferred Pay Now + Delivery payment timing for non-restaurant MoMo orders:
-- Payment is requested only after merchant prepares (READY) and a delivery agent explicitly accepts.

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS pay_after_agent_assigned boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS payment_requested_at timestamptz NULL;

-- Partial index for counting a client's unpaid-window cancellations (repeat non-payer threshold).
CREATE INDEX IF NOT EXISTS idx_orders_client_pay_after_agent_unpaid_cancel
  ON public.orders (client_id)
  WHERE pay_after_agent_assigned = true
    AND current_status = 'cancelled'::order_status
    AND cancellation_reason_id = 20;

-- Partial index for sweeping overdue unpaid assigned orders if the scheduled timer is missed.
CREATE INDEX IF NOT EXISTS idx_orders_pay_after_agent_unpaid_sweep
  ON public.orders (payment_requested_at)
  WHERE pay_after_agent_assigned = true
    AND current_status = 'assigned_to_agent'::order_status
    AND payment_requested_at IS NOT NULL;

-- Payment window length (minutes) after an agent accepts a deferred Pay Now delivery order.
INSERT INTO public.application_configurations (
  config_key, config_name, description, data_type, number_value,
  min_value, max_value, country_code, status, version, tags
)
SELECT
  'pay_after_agent_assigned_window_minutes',
  'Pay-after-agent-assigned payment window (minutes)',
  'Minutes a client has to complete Mobile Money payment after a delivery agent accepts a deferred Pay Now delivery order.',
  'number', 15, 5, 120, NULL, 'active', 1,
  ARRAY['orders', 'payment']
WHERE NOT EXISTS (
  SELECT 1 FROM public.application_configurations
  WHERE config_key = 'pay_after_agent_assigned_window_minutes' AND country_code IS NULL
);

-- Repeat non-payer threshold: after this many unpaid-window cancellations, client falls back to Pay Now at placement.
INSERT INTO public.application_configurations (
  config_key, config_name, description, data_type, number_value,
  min_value, max_value, country_code, status, version, tags
)
SELECT
  'pay_after_agent_assigned_max_misses',
  'Pay-after-agent-assigned max unpaid misses',
  'Number of unpaid-window cancellations on deferred Pay Now delivery orders after which a client must pay at order placement.',
  'number', 3, 1, 20, NULL, 'active', 1,
  ARRAY['orders', 'payment']
WHERE NOT EXISTS (
  SELECT 1 FROM public.application_configurations
  WHERE config_key = 'pay_after_agent_assigned_max_misses' AND country_code IS NULL
);

-- In-app message types for agent assignment and pickup switch notifications.
INSERT INTO public.message_types (id, description)
VALUES
  ('DELIVERY_AGENT_ASSIGNED', 'Delivery agent assigned or reassigned to a customer order'),
  ('ORDER_SWITCHED_TO_PICKUP', 'Customer switched a delivery order to store pickup')
ON CONFLICT (id) DO NOTHING;

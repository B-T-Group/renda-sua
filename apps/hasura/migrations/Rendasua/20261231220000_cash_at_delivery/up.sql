-- Cash at Delivery: internal-agent cash pickup/delivery columns,
-- append-only agent_cash_ledger, materialized agent_cash_balances with atomic trigger,
-- and configurable per-currency owed limits.

-- 1. Ensure 'cash' exists in payment_source_enum.
ALTER TYPE public.payment_source_enum ADD VALUE IF NOT EXISTS 'cash';

-- 2. Merchant cash handoff columns on orders.
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS merchant_cash_paid_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS merchant_cash_paid_by_user_id UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS merchant_cash_received_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS merchant_cash_received_by_user_id UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS merchant_cash_amount NUMERIC(12, 2) NULL;

COMMENT ON COLUMN public.orders.merchant_cash_paid_at IS
  'Timestamp when the assigned internal agent confirmed paying the merchant in cash at pickup for a Cash at Delivery order.';
COMMENT ON COLUMN public.orders.merchant_cash_paid_by_user_id IS
  'User ID of the internal agent who confirmed paying cash to the merchant at pickup.';
COMMENT ON COLUMN public.orders.merchant_cash_received_at IS
  'Timestamp when the merchant or authorized delegate confirmed receiving cash from the internal agent at pickup.';
COMMENT ON COLUMN public.orders.merchant_cash_received_by_user_id IS
  'User ID of the business owner or delegate who confirmed receiving cash from the internal agent.';
COMMENT ON COLUMN public.orders.merchant_cash_amount IS
  'Snapshotted merchant earnings (business_net_total) paid in cash by the internal agent at pickup.';

-- 3. Partial indexes on orders for Cash at Delivery standing & active agent exposure.
CREATE INDEX IF NOT EXISTS idx_orders_client_cash_delivery_open
  ON public.orders (client_id, created_at DESC)
  WHERE payment_method = 'cash_at_delivery'
    AND current_status NOT IN ('complete', 'cancelled', 'failed', 'refunded');

CREATE INDEX IF NOT EXISTS idx_orders_client_cash_delivery_completed
  ON public.orders (client_id, completed_at DESC)
  WHERE payment_method = 'cash_at_delivery'
    AND current_status = 'complete';

CREATE INDEX IF NOT EXISTS idx_orders_agent_cash_delivery_active
  ON public.orders (assigned_agent_id, created_at DESC)
  WHERE payment_method = 'cash_at_delivery'
    AND current_status IN ('assigned_to_agent', 'picked_up', 'out_for_delivery', 'awaiting_client_confirmation');

-- 4. Materialized per-agent per-currency cash owed balance.
CREATE TABLE IF NOT EXISTS public.agent_cash_balances (
  agent_id UUID NOT NULL REFERENCES public.agents(id) ON DELETE CASCADE,
  currency TEXT NOT NULL,
  owed_balance NUMERIC(12, 2) NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (agent_id, currency)
);

COMMENT ON TABLE public.agent_cash_balances IS
  'Materialized net cash balance each internal agent owes Rendasua per currency (> 0 agent owes Rendasua; < 0 Rendasua owes agent reimbursement).';

CREATE INDEX IF NOT EXISTS idx_agent_cash_balances_currency_owed
  ON public.agent_cash_balances (currency, owed_balance DESC);

-- 5. Append-only idempotent agent cash ledger.
CREATE TABLE IF NOT EXISTS public.agent_cash_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id UUID NOT NULL REFERENCES public.agents(id) ON DELETE CASCADE,
  order_id UUID NULL REFERENCES public.orders(id) ON DELETE SET NULL,
  currency TEXT NOT NULL,
  entry_type TEXT NOT NULL CHECK (
    entry_type IN (
      'delivery_owed',
      'remittance_received',
      'refusal_reimbursement',
      'reimbursement_paid',
      'manual_adjustment'
    )
  ),
  amount NUMERIC(12, 2) NOT NULL,
  client_cash_collected NUMERIC(12, 2) NULL,
  merchant_cash_paid NUMERIC(12, 2) NULL,
  agent_delivery_pay NUMERIC(12, 2) NULL,
  rendasua_commission NUMERIC(12, 2) NULL,
  rendasua_service_fee NUMERIC(12, 2) NULL,
  rendasua_delivery_share NUMERIC(12, 2) NULL,
  platform_tax_amount NUMERIC(12, 2) NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  reference TEXT NULL,
  notes TEXT NULL,
  recorded_by_user_id UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.agent_cash_ledger IS
  'Append-only ledger of Cash at Delivery amounts owed by internal agents to Rendasua, off-platform remittances received by ops, and refusal reimbursements.';

CREATE INDEX IF NOT EXISTS idx_agent_cash_ledger_agent_currency_created
  ON public.agent_cash_ledger (agent_id, currency, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_agent_cash_ledger_order
  ON public.agent_cash_ledger (order_id)
  WHERE order_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_agent_cash_ledger_created
  ON public.agent_cash_ledger (created_at DESC);

-- 6. Atomic trigger keeping agent_cash_balances strictly in sync with agent_cash_ledger.
CREATE OR REPLACE FUNCTION public.apply_agent_cash_ledger_entry()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.agent_cash_balances (agent_id, currency, owed_balance, updated_at)
  VALUES (NEW.agent_id, UPPER(NEW.currency), NEW.amount, NOW())
  ON CONFLICT (agent_id, currency)
  DO UPDATE SET
    owed_balance = ROUND((public.agent_cash_balances.owed_balance + EXCLUDED.owed_balance)::numeric, 2),
    updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_agent_cash_ledger_balance ON public.agent_cash_ledger;
CREATE TRIGGER trg_agent_cash_ledger_balance
  AFTER INSERT ON public.agent_cash_ledger
  FOR EACH ROW
  EXECUTE FUNCTION public.apply_agent_cash_ledger_entry();

-- 7. Configurable per-currency owed limits in application_configurations.
INSERT INTO public.application_configurations (
  config_key, config_name, description, data_type, number_value,
  min_value, max_value, country_code, status, version, tags
)
SELECT
  'agent_cash_owed_limit_xaf',
  'Agent Cash at Delivery owed limit (XAF)',
  'Maximum XAF balance an internal agent can owe Rendasua from Cash at Delivery orders before new cash orders are blocked.',
  'number', 50000, 1000, 5000000, NULL, 'active', 1,
  ARRAY['orders', 'cash_at_delivery', 'agents']
WHERE NOT EXISTS (
  SELECT 1 FROM public.application_configurations
  WHERE config_key = 'agent_cash_owed_limit_xaf' AND country_code IS NULL
);

INSERT INTO public.application_configurations (
  config_key, config_name, description, data_type, number_value,
  min_value, max_value, country_code, status, version, tags
)
SELECT
  'agent_cash_owed_limit_cad',
  'Agent Cash at Delivery owed limit (CAD)',
  'Maximum CAD balance an internal agent can owe Rendasua from Cash at Delivery orders before new cash orders are blocked.',
  'number', 150, 10, 10000, NULL, 'active', 1,
  ARRAY['orders', 'cash_at_delivery', 'agents']
WHERE NOT EXISTS (
  SELECT 1 FROM public.application_configurations
  WHERE config_key = 'agent_cash_owed_limit_cad' AND country_code IS NULL
);

INSERT INTO public.application_configurations (
  config_key, config_name, description, data_type, number_value,
  min_value, max_value, country_code, status, version, tags
)
SELECT
  'agent_cash_owed_limit_usd',
  'Agent Cash at Delivery owed limit (USD)',
  'Maximum USD balance an internal agent can owe Rendasua from Cash at Delivery orders before new cash orders are blocked.',
  'number', 100, 10, 10000, NULL, 'active', 1,
  ARRAY['orders', 'cash_at_delivery', 'agents']
WHERE NOT EXISTS (
  SELECT 1 FROM public.application_configurations
  WHERE config_key = 'agent_cash_owed_limit_usd' AND country_code IS NULL
);

INSERT INTO public.application_configurations (
  config_key, config_name, description, data_type, number_value,
  min_value, max_value, country_code, status, version, tags
)
SELECT
  'agent_cash_owed_limit_cdf',
  'Agent Cash at Delivery owed limit (CDF)',
  'Maximum CDF balance an internal agent can owe Rendasua from Cash at Delivery orders before new cash orders are blocked.',
  'number', 250000, 5000, 50000000, NULL, 'active', 1,
  ARRAY['orders', 'cash_at_delivery', 'agents']
WHERE NOT EXISTS (
  SELECT 1 FROM public.application_configurations
  WHERE config_key = 'agent_cash_owed_limit_cdf' AND country_code IS NULL
);

INSERT INTO public.application_configurations (
  config_key, config_name, description, data_type, number_value,
  min_value, max_value, country_code, status, version, tags
)
SELECT
  'agent_cash_owed_limit',
  'Agent Cash at Delivery owed limit (default fallback)',
  'Fallback maximum cash owed balance for currencies without a dedicated agent_cash_owed_limit_<currency> configuration.',
  'number', 50000, 10, 50000000, NULL, 'active', 1,
  ARRAY['orders', 'cash_at_delivery', 'agents']
WHERE NOT EXISTS (
  SELECT 1 FROM public.application_configurations
  WHERE config_key = 'agent_cash_owed_limit' AND country_code IS NULL
);

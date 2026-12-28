-- Payment method fee configurations (collections & disbursements) with independent bearers
-- and transaction/order fee snapshots.

CREATE TABLE IF NOT EXISTS public.payment_method_fee_configs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  country_code text NOT NULL,
  provider text NOT NULL,
  network text NOT NULL DEFAULT 'DEFAULT',
  currency text NOT NULL,
  collection_fee_bearer text NOT NULL DEFAULT 'PLATFORM'
    CHECK (collection_fee_bearer IN ('PLATFORM', 'MERCHANT', 'CUSTOMER')),
  disbursement_fee_bearer text NOT NULL DEFAULT 'PLATFORM'
    CHECK (disbursement_fee_bearer IN ('PLATFORM', 'MERCHANT')),
  collection_fee_rate_bps integer NOT NULL DEFAULT 0
    CHECK (collection_fee_rate_bps >= 0 AND collection_fee_rate_bps <= 10000),
  disbursement_fee_rate_bps integer NOT NULL DEFAULT 0
    CHECK (disbursement_fee_rate_bps >= 0 AND disbursement_fee_rate_bps <= 10000),
  collection_fixed_fee numeric(14,4) NOT NULL DEFAULT 0
    CHECK (collection_fixed_fee >= 0),
  collection_min_fee numeric(14,4) NULL
    CHECK (collection_min_fee IS NULL OR collection_min_fee >= 0),
  collection_max_fee numeric(14,4) NULL
    CHECK (collection_max_fee IS NULL OR collection_max_fee >= 0),
  disbursement_fixed_fee numeric(14,4) NOT NULL DEFAULT 0
    CHECK (disbursement_fixed_fee >= 0),
  disbursement_min_fee numeric(14,4) NULL
    CHECK (disbursement_min_fee IS NULL OR disbursement_min_fee >= 0),
  disbursement_max_fee numeric(14,4) NULL
    CHECK (disbursement_max_fee IS NULL OR disbursement_max_fee >= 0),
  is_active boolean NOT NULL DEFAULT true,
  notes text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid NULL,
  CONSTRAINT payment_method_fee_configs_collection_minmax_check
    CHECK (collection_max_fee IS NULL OR collection_min_fee IS NULL OR collection_max_fee >= collection_min_fee),
  CONSTRAINT payment_method_fee_configs_disbursement_minmax_check
    CHECK (disbursement_max_fee IS NULL OR disbursement_min_fee IS NULL OR disbursement_max_fee >= disbursement_min_fee)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_payment_method_fee_configs_key
  ON public.payment_method_fee_configs (country_code, provider, network, currency);

CREATE INDEX IF NOT EXISTS idx_payment_method_fee_configs_country_active
  ON public.payment_method_fee_configs (country_code, is_active);

-- Seed PawaPay DRC (CD) networks (CDF & USD) and existing active providers.
-- All seeded rows default to PLATFORM bearer so live checkout/payout totals do not shift unexpectedly.
INSERT INTO public.payment_method_fee_configs (
  country_code, provider, network, currency,
  collection_fee_bearer, disbursement_fee_bearer,
  collection_fee_rate_bps, disbursement_fee_rate_bps,
  collection_fixed_fee, disbursement_fixed_fee,
  is_active, notes
) VALUES
  -- PawaPay DRC (CD) - Vodacom M-Pesa (2.5% collection / 2.0% disbursement)
  ('CD', 'pawapay', 'VODACOM_MPESA_COD', 'CDF', 'PLATFORM', 'PLATFORM', 250, 200, 0, 0, true, 'PawaPay DRC Standard: Vodacom M-Pesa (1.5% MMO + 1% PawaPay collection; 1% MMO + 1% PawaPay payout)'),
  ('CD', 'pawapay', 'VODACOM_MPESA_COD', 'USD', 'PLATFORM', 'PLATFORM', 250, 200, 0, 0, true, 'PawaPay DRC Standard: Vodacom M-Pesa USD'),
  -- PawaPay DRC (CD) - Orange Money (3.0% collection / 1.0% disbursement)
  ('CD', 'pawapay', 'ORANGE_COD', 'CDF', 'PLATFORM', 'PLATFORM', 300, 100, 0, 0, true, 'PawaPay DRC Standard: Orange Money (2.0% MMO + 1% PawaPay collection; 1% PawaPay payout)'),
  ('CD', 'pawapay', 'ORANGE_COD', 'USD', 'PLATFORM', 'PLATFORM', 300, 100, 0, 0, true, 'PawaPay DRC Standard: Orange Money USD'),
  -- PawaPay DRC (CD) - Airtel Money (3.2% collection / 2.16% disbursement)
  ('CD', 'pawapay', 'AIRTEL_COD', 'CDF', 'PLATFORM', 'PLATFORM', 320, 216, 0, 0, true, 'PawaPay DRC Standard: Airtel Money (2.2% MMO + 1% PawaPay collection; 1.16% MMO + 1% PawaPay payout)'),
  ('CD', 'pawapay', 'AIRTEL_COD', 'USD', 'PLATFORM', 'PLATFORM', 320, 216, 0, 0, true, 'PawaPay DRC Standard: Airtel Money USD'),
  -- Existing active providers (PLATFORM bearer by default)
  ('CM', 'freemopay', 'DEFAULT', 'XAF', 'PLATFORM', 'PLATFORM', 0, 0, 0, 0, true, 'Cameroon FreemoPay default fee config (PLATFORM bearer)'),
  ('GA', 'mypvit', 'DEFAULT', 'XAF', 'PLATFORM', 'PLATFORM', 0, 0, 0, 0, true, 'Gabon MyPVit default fee config (PLATFORM bearer)'),
  ('TG', 'fedapay', 'DEFAULT', 'XOF', 'PLATFORM', 'PLATFORM', 0, 0, 0, 0, true, 'Togo FedaPay default fee config (PLATFORM bearer)'),
  ('CA', 'stripe', 'DEFAULT', 'CAD', 'PLATFORM', 'PLATFORM', 290, 0, 0.30, 0, true, 'Canada Stripe standard card processing (2.9% + $0.30 CAD, PLATFORM bearer)')
ON CONFLICT (country_code, provider, network, currency) DO NOTHING;

-- Snapshot columns on mobile_payment_transactions
ALTER TABLE public.mobile_payment_transactions
  ADD COLUMN IF NOT EXISTS payment_fee_config_id uuid NULL
    REFERENCES public.payment_method_fee_configs(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS fee_direction text NULL,
  ADD COLUMN IF NOT EXISTS fee_bearer text NULL,
  ADD COLUMN IF NOT EXISTS fee_rate_bps integer NULL,
  ADD COLUMN IF NOT EXISTS fee_amount numeric(14,4) NULL,
  ADD COLUMN IF NOT EXISTS gross_amount numeric(14,4) NULL,
  ADD COLUMN IF NOT EXISTS net_amount numeric(14,4) NULL;

ALTER TABLE public.mobile_payment_transactions
  DROP CONSTRAINT IF EXISTS mobile_payment_transactions_fee_direction_check;
ALTER TABLE public.mobile_payment_transactions
  ADD CONSTRAINT mobile_payment_transactions_fee_direction_check
  CHECK (fee_direction IS NULL OR fee_direction IN ('COLLECTION', 'DISBURSEMENT'));

ALTER TABLE public.mobile_payment_transactions
  DROP CONSTRAINT IF EXISTS mobile_payment_transactions_fee_bearer_check;
ALTER TABLE public.mobile_payment_transactions
  ADD CONSTRAINT mobile_payment_transactions_fee_bearer_check
  CHECK (fee_bearer IS NULL OR fee_bearer IN ('PLATFORM', 'MERCHANT', 'CUSTOMER'));

-- Snapshot columns on orders (never exposed to business-facing Hasura permissions)
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS payment_collection_fee_amount numeric(14,4) NULL,
  ADD COLUMN IF NOT EXISTS payment_collection_fee_bearer text NULL,
  ADD COLUMN IF NOT EXISTS payment_collection_fee_rate_bps integer NULL;

ALTER TABLE public.orders
  DROP CONSTRAINT IF EXISTS orders_payment_collection_fee_bearer_check;
ALTER TABLE public.orders
  ADD CONSTRAINT orders_payment_collection_fee_bearer_check
  CHECK (payment_collection_fee_bearer IS NULL OR payment_collection_fee_bearer IN ('PLATFORM', 'MERCHANT', 'CUSTOMER'));

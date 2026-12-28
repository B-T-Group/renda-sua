-- Extend country_onboarding_configs into the single country master table
-- and add backend-only country_onboarding_runs audit log.

ALTER TABLE public.country_onboarding_configs
  ADD COLUMN IF NOT EXISTS country_name text NULL,
  ADD COLUMN IF NOT EXISTS country_aliases text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS dial_code text NULL,
  ADD COLUMN IF NOT EXISTS default_language text NOT NULL DEFAULT 'en',
  ADD COLUMN IF NOT EXISTS timezone text NOT NULL DEFAULT 'UTC',
  ADD COLUMN IF NOT EXISTS currency_decimals smallint NOT NULL DEFAULT 2,
  ADD COLUMN IF NOT EXISTS market_region text NOT NULL DEFAULT 'other',
  ADD COLUMN IF NOT EXISTS payment_rail text NOT NULL DEFAULT 'cash_only',
  ADD COLUMN IF NOT EXISTS signup_otp_channel text NOT NULL DEFAULT 'email',
  ADD COLUMN IF NOT EXISTS launch_status text NOT NULL DEFAULT 'live',
  ADD COLUMN IF NOT EXISTS boost_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS tax_mode text NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS tax_rate_percent numeric(6,3) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS diaspora_payer_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS cash_at_pickup_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS max_cash_order_amount numeric(15,2) NULL;

ALTER TABLE public.country_onboarding_configs
  DROP CONSTRAINT IF EXISTS country_onboarding_configs_language_check;
ALTER TABLE public.country_onboarding_configs
  ADD CONSTRAINT country_onboarding_configs_language_check
  CHECK (default_language IN ('en', 'fr'));

ALTER TABLE public.country_onboarding_configs
  DROP CONSTRAINT IF EXISTS country_onboarding_configs_region_check;
ALTER TABLE public.country_onboarding_configs
  ADD CONSTRAINT country_onboarding_configs_region_check
  CHECK (market_region IN ('africa', 'other'));

ALTER TABLE public.country_onboarding_configs
  DROP CONSTRAINT IF EXISTS country_onboarding_configs_payment_rail_check;
ALTER TABLE public.country_onboarding_configs
  ADD CONSTRAINT country_onboarding_configs_payment_rail_check
  CHECK (payment_rail IN ('stripe', 'mobile_money', 'cash_only'));

ALTER TABLE public.country_onboarding_configs
  DROP CONSTRAINT IF EXISTS country_onboarding_configs_otp_channel_check;
ALTER TABLE public.country_onboarding_configs
  ADD CONSTRAINT country_onboarding_configs_otp_channel_check
  CHECK (signup_otp_channel IN ('sms', 'email'));

ALTER TABLE public.country_onboarding_configs
  DROP CONSTRAINT IF EXISTS country_onboarding_configs_launch_status_check;
ALTER TABLE public.country_onboarding_configs
  ADD CONSTRAINT country_onboarding_configs_launch_status_check
  CHECK (launch_status IN ('preview', 'live', 'paused'));

ALTER TABLE public.country_onboarding_configs
  DROP CONSTRAINT IF EXISTS country_onboarding_configs_tax_mode_check;
ALTER TABLE public.country_onboarding_configs
  ADD CONSTRAINT country_onboarding_configs_tax_mode_check
  CHECK (tax_mode IN ('none', 'stripe_tax', 'fixed'));

CREATE INDEX IF NOT EXISTS idx_country_onboarding_configs_launch_status
  ON public.country_onboarding_configs (launch_status);

CREATE INDEX IF NOT EXISTS idx_country_onboarding_configs_payment_rail
  ON public.country_onboarding_configs (payment_rail);

-- Backfill existing seeded rows with accurate master metadata
UPDATE public.country_onboarding_configs
SET country_name = 'Cameroon',
    country_aliases = ARRAY['CAMEROON', 'CAMEROUN'],
    dial_code = '+237',
    default_language = 'fr',
    timezone = 'Africa/Douala',
    currency_decimals = 0,
    market_region = 'africa',
    payment_rail = 'mobile_money',
    signup_otp_channel = 'sms',
    launch_status = CASE WHEN signup_enabled THEN 'live' ELSE 'paused' END,
    boost_enabled = true,
    tax_mode = 'none',
    tax_rate_percent = 0,
    diaspora_payer_enabled = false,
    cash_at_pickup_enabled = true
WHERE country_code = 'CM' AND country_name IS NULL;

UPDATE public.country_onboarding_configs
SET country_name = 'Gabon',
    country_aliases = ARRAY['GABON'],
    dial_code = '+241',
    default_language = 'fr',
    timezone = 'Africa/Libreville',
    currency_decimals = 0,
    market_region = 'africa',
    payment_rail = 'mobile_money',
    signup_otp_channel = 'sms',
    launch_status = CASE WHEN signup_enabled THEN 'live' ELSE 'paused' END,
    boost_enabled = true,
    tax_mode = 'none',
    tax_rate_percent = 0,
    diaspora_payer_enabled = false,
    cash_at_pickup_enabled = true
WHERE country_code = 'GA' AND country_name IS NULL;

UPDATE public.country_onboarding_configs
SET country_name = 'Togo',
    country_aliases = ARRAY['TOGO'],
    dial_code = '+228',
    default_language = 'fr',
    timezone = 'Africa/Lome',
    currency_decimals = 0,
    market_region = 'africa',
    payment_rail = 'cash_only',
    signup_otp_channel = 'sms',
    launch_status = CASE WHEN signup_enabled THEN 'live' ELSE 'paused' END,
    boost_enabled = false,
    tax_mode = 'none',
    tax_rate_percent = 0,
    diaspora_payer_enabled = false,
    cash_at_pickup_enabled = true
WHERE country_code = 'TG' AND country_name IS NULL;

UPDATE public.country_onboarding_configs
SET country_name = 'Benin',
    country_aliases = ARRAY['BENIN', 'BÉNIN'],
    dial_code = '+229',
    default_language = 'fr',
    timezone = 'Africa/Porto-Novo',
    currency_decimals = 0,
    market_region = 'africa',
    payment_rail = 'cash_only',
    signup_otp_channel = 'sms',
    launch_status = CASE WHEN signup_enabled THEN 'live' ELSE 'paused' END,
    boost_enabled = false,
    tax_mode = 'none',
    tax_rate_percent = 0,
    diaspora_payer_enabled = false,
    cash_at_pickup_enabled = true
WHERE country_code = 'BJ' AND country_name IS NULL;

UPDATE public.country_onboarding_configs
SET country_name = 'Côte d''Ivoire',
    country_aliases = ARRAY['COTE D''IVOIRE', 'COTE D''IVOIRE (IVORY COAST)', 'IVORY COAST', 'CÔTE D''IVOIRE'],
    dial_code = '+225',
    default_language = 'fr',
    timezone = 'Africa/Abidjan',
    currency_decimals = 0,
    market_region = 'africa',
    payment_rail = 'cash_only',
    signup_otp_channel = 'sms',
    launch_status = CASE WHEN signup_enabled THEN 'live' ELSE 'paused' END,
    boost_enabled = false,
    tax_mode = 'none',
    tax_rate_percent = 0,
    diaspora_payer_enabled = false,
    cash_at_pickup_enabled = true
WHERE country_code = 'CI' AND country_name IS NULL;

UPDATE public.country_onboarding_configs
SET country_name = 'Republic of the Congo',
    country_aliases = ARRAY['CONGO', 'REPUBLIC OF THE CONGO', 'REPUBLIC OF CONGO', 'CONGO-BRAZZAVILLE'],
    dial_code = '+242',
    default_language = 'fr',
    timezone = 'Africa/Brazzaville',
    currency_decimals = 0,
    market_region = 'africa',
    payment_rail = 'cash_only',
    signup_otp_channel = 'sms',
    launch_status = CASE WHEN signup_enabled THEN 'live' ELSE 'paused' END,
    boost_enabled = false,
    tax_mode = 'none',
    tax_rate_percent = 0,
    diaspora_payer_enabled = false,
    cash_at_pickup_enabled = true
WHERE country_code = 'CG' AND country_name IS NULL;

UPDATE public.country_onboarding_configs
SET country_name = 'Democratic Republic of the Congo',
    country_aliases = ARRAY['DEMOCRATIC REPUBLIC OF THE CONGO', 'DEMOCRATIC REPUBLIC OF CONGO', 'DR CONGO', 'DRC', 'RDC', 'RDC CONGO'],
    dial_code = '+243',
    default_language = 'fr',
    timezone = 'Africa/Kinshasa',
    currency_decimals = 2,
    market_region = 'africa',
    payment_rail = 'cash_only',
    signup_otp_channel = 'sms',
    launch_status = CASE WHEN signup_enabled THEN 'live' ELSE 'paused' END,
    boost_enabled = false,
    tax_mode = 'none',
    tax_rate_percent = 0,
    diaspora_payer_enabled = false,
    cash_at_pickup_enabled = true
WHERE country_code = 'CD' AND country_name IS NULL;

UPDATE public.country_onboarding_configs
SET country_name = 'Senegal',
    country_aliases = ARRAY['SENEGAL', 'SÉNÉGAL'],
    dial_code = '+221',
    default_language = 'fr',
    timezone = 'Africa/Dakar',
    currency_decimals = 0,
    market_region = 'africa',
    payment_rail = 'cash_only',
    signup_otp_channel = 'sms',
    launch_status = CASE WHEN signup_enabled THEN 'live' ELSE 'paused' END,
    boost_enabled = false,
    tax_mode = 'none',
    tax_rate_percent = 0,
    diaspora_payer_enabled = false,
    cash_at_pickup_enabled = true
WHERE country_code = 'SN' AND country_name IS NULL;

UPDATE public.country_onboarding_configs
SET country_name = 'Canada',
    country_aliases = ARRAY['CANADA'],
    dial_code = '+1',
    default_language = 'en',
    timezone = 'America/Toronto',
    currency_decimals = 2,
    market_region = 'other',
    payment_rail = 'stripe',
    signup_otp_channel = 'email',
    launch_status = CASE WHEN signup_enabled THEN 'live' ELSE 'paused' END,
    boost_enabled = true,
    tax_mode = 'stripe_tax',
    tax_rate_percent = 0,
    diaspora_payer_enabled = true,
    cash_at_pickup_enabled = false
WHERE country_code = 'CA' AND country_name IS NULL;

UPDATE public.country_onboarding_configs
SET country_name = 'United States',
    country_aliases = ARRAY['UNITED STATES', 'USA', 'UNITED STATES OF AMERICA'],
    dial_code = '+1',
    default_language = 'en',
    timezone = 'America/New_York',
    currency_decimals = 2,
    market_region = 'other',
    payment_rail = 'stripe',
    signup_otp_channel = 'email',
    launch_status = CASE WHEN signup_enabled THEN 'live' ELSE 'paused' END,
    boost_enabled = true,
    tax_mode = 'stripe_tax',
    tax_rate_percent = 0,
    diaspora_payer_enabled = true,
    cash_at_pickup_enabled = false
WHERE country_code = 'US' AND country_name IS NULL;

UPDATE public.country_onboarding_configs
SET country_name = 'Philippines',
    country_aliases = ARRAY['PHILIPPINES'],
    dial_code = '+63',
    default_language = 'en',
    timezone = 'Asia/Manila',
    currency_decimals = 2,
    market_region = 'other',
    payment_rail = 'stripe',
    signup_otp_channel = 'email',
    launch_status = CASE WHEN signup_enabled THEN 'live' ELSE 'paused' END,
    boost_enabled = true,
    tax_mode = 'none',
    tax_rate_percent = 0,
    diaspora_payer_enabled = true,
    cash_at_pickup_enabled = false
WHERE country_code = 'PH' AND country_name IS NULL;

-- Ensure all standard delivery_configs keys exist before country onboarding inserts into country_delivery_configs
INSERT INTO public.delivery_configs (config_key, description) VALUES
  ('normal_delivery_base_fee', 'Base delivery fee for standard deliveries'),
  ('fast_delivery_base_fee', 'Base delivery fee for fast deliveries'),
  ('per_km_delivery_fee', 'Per-kilometer delivery fee'),
  ('max_per_km_delivery_fee', 'Maximum per-kilometer delivery fee component'),
  ('max_delivery_fee', 'Maximum total delivery fee charged to the customer'),
  ('free_delivery_commission_threshold', 'Commission threshold for waiving customer delivery fee'),
  ('failed_delivery_fees', 'Flat fee applied on failed deliveries'),
  ('currency', 'Default delivery currency ISO-4217 code'),
  ('timezone', 'IANA timezone for delivery time slots'),
  ('delivery_availability_radius_km', 'Agent eligibility radius in kilometers for offering delivery'),
  ('fast_delivery_sla', 'Fast delivery SLA in hours'),
  ('fast_delivery_enabled', 'Whether fast delivery is enabled for the country'),
  ('fast_delivery_service_hours', 'Operating hours JSON for fast delivery')
ON CONFLICT (config_key) DO NOTHING;

-- Backend-only audit log for country onboarding, launch, pause, and rollback runs
CREATE TABLE IF NOT EXISTS public.country_onboarding_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  country_code bpchar(2) NOT NULL,
  action text NOT NULL CHECK (action IN ('onboard', 'launch', 'pause', 'rollback')),
  idempotency_key text NOT NULL,
  actor_user_id uuid NULL,
  status text NOT NULL DEFAULT 'committed' CHECK (status IN ('committed', 'rolled_back', 'failed')),
  existing_policy text NOT NULL DEFAULT 'preserve' CHECK (existing_policy IN ('preserve', 'update')),
  launch_status text NOT NULL DEFAULT 'preview' CHECK (launch_status IN ('preview', 'live', 'paused')),
  request_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  before_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  after_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  rows_summary jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_country_onboarding_runs_country_idempotency
  ON public.country_onboarding_runs (country_code, idempotency_key);

CREATE INDEX IF NOT EXISTS idx_country_onboarding_runs_country_created
  ON public.country_onboarding_runs (country_code, created_at DESC);

COMMENT ON TABLE public.country_onboarding_runs IS
  'Backend-only audit and idempotency log for admin country onboarding runs, launches, pauses, and preview rollbacks.';

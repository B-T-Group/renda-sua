-- Boost ads (Samuel, 2026-12-16): businesses pay Rendasua to run a paid Facebook/Instagram
-- link ad for one store location, under Rendasua's Page. Backend-only; nothing is shown in the
-- apps yet. Packages and the fee are editable settings (not hard-coded, not a feature flag).
--
-- Money columns: ad_budget_amount and fee_amount are always stored separately
-- (Developer Policy 10.6 asks us to be able to disclose Meta spend apart from our fee).
-- total_amount = ad_budget_amount + fee_amount, in the currency the business paid (XAF or CAD).
-- meta_spend_cad is the fixed lifetime budget we give Meta (the ad account is in CAD).

-- 1. Packages (editable settings). Prices are the AD BUDGET before Rendasua's fee.
CREATE TABLE public.business_boost_packages (
  id text PRIMARY KEY CHECK (id ~ '^[a-z0-9_]{3,40}$'),
  name_en text NOT NULL CHECK (char_length(name_en) BETWEEN 1 AND 60),
  name_fr text NOT NULL CHECK (char_length(name_fr) BETWEEN 1 AND 60),
  xaf_price integer NOT NULL CHECK (xaf_price > 0),
  cad_price numeric(10,2) NOT NULL CHECK (cad_price > 0),
  cad_ad_spend numeric(10,2) NOT NULL CHECK (cad_ad_spend > 0),
  duration_days integer NOT NULL CHECK (duration_days BETWEEN 1 AND 60),
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER set_public_business_boost_packages_updated_at
  BEFORE UPDATE ON public.business_boost_packages
  FOR EACH ROW EXECUTE FUNCTION public.set_current_timestamp_updated_at();

COMMENT ON TABLE public.business_boost_packages IS
  'Boost ad packages. xaf_price/cad_price = ad budget before fee; cad_ad_spend = fixed Meta lifetime budget (CAD ad account). CAD values pending Samuel confirmation.';

-- CAD values are a proposal (about 435 XAF = 1 CAD, a small buffer under the market rate):
-- Canadian businesses pay the same CAD budget that Meta spends. Samuel to confirm.
INSERT INTO public.business_boost_packages
  (id, name_en, name_fr, xaf_price, cad_price, cad_ad_spend, duration_days, sort_order)
VALUES
  ('boost_3d', 'Starter, 3 days', 'Découverte, 3 jours', 10000, 23.00, 23.00, 3, 10),
  ('boost_7d', 'Standard, 7 days', 'Standard, 7 jours', 25000, 57.00, 57.00, 7, 20),
  ('boost_14d', 'Max, 14 days', 'Max, 14 jours', 50000, 115.00, 115.00, 14, 30)
ON CONFLICT (id) DO NOTHING;

-- 2. Fee % on top of the ad budget (20 %: 10,000 budget + 2,000 fee = 12,000 total).
INSERT INTO public.application_configurations (
  config_key, config_name, description, data_type, number_value,
  min_value, max_value, country_code, status, version, tags
)
SELECT
  'business_boost_fee_percent',
  'Boost ads fee percent',
  'Rendasua fee charged ON TOP of the boost ad budget, as a percent of the package price. Snapshotted on each boost (business_boosts.fee_percent). Country row first, then global row.',
  'number', 20, 0, 100, NULL, 'active', 1,
  ARRAY['boosts', 'pricing']
WHERE NOT EXISTS (
  SELECT 1 FROM public.application_configurations
  WHERE config_key = 'business_boost_fee_percent' AND country_code IS NULL
);

-- 3. Boosts.
CREATE TABLE public.business_boosts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  business_location_id uuid NOT NULL REFERENCES public.business_locations(id) ON DELETE RESTRICT,
  package_id text NOT NULL REFERENCES public.business_boost_packages(id) ON DELETE RESTRICT,
  created_by_user_id uuid NULL REFERENCES public.users(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN (
    'draft', 'pending_payment', 'paid', 'in_review', 'submitted', 'in_meta_review',
    'active', 'completed', 'rejected', 'refunded', 'cancelled'
  )),
  currency text NOT NULL CHECK (currency IN ('XAF', 'CAD')),
  ad_budget_amount numeric(12,2) NOT NULL CHECK (ad_budget_amount > 0),
  fee_percent numeric(5,2) NOT NULL CHECK (fee_percent >= 0 AND fee_percent <= 100),
  fee_amount numeric(12,2) NOT NULL CHECK (fee_amount >= 0),
  total_amount numeric(12,2) NOT NULL,
  meta_spend_cad numeric(10,2) NOT NULL CHECK (meta_spend_cad > 0),
  duration_days integer NOT NULL CHECK (duration_days BETWEEN 1 AND 60),
  languages text[] NOT NULL DEFAULT ARRAY['fr', 'en']::text[]
    CHECK (cardinality(languages) BETWEEN 1 AND 2 AND languages <@ ARRAY['fr', 'en']::text[]),
  custom_text text NULL CHECK (custom_text IS NULL OR char_length(custom_text) <= 500),
  website_url text NULL CHECK (website_url IS NULL OR char_length(website_url) <= 500),
  contact_phone text NULL CHECK (contact_phone IS NULL OR char_length(contact_phone) <= 40),
  target_radius_km integer NOT NULL DEFAULT 10 CHECK (target_radius_km BETWEEN 1 AND 80),
  targeting jsonb NULL,
  payment_rail text NULL CHECK (payment_rail IS NULL OR payment_rail IN ('mobile_money', 'stripe', 'wallet')),
  payment_reference text NULL,
  paid_at timestamptz NULL,
  approved_at timestamptz NULL,
  approved_by_user_id uuid NULL REFERENCES public.users(id) ON DELETE SET NULL,
  submitted_at timestamptz NULL,
  meta_review_started_at timestamptz NULL,
  activated_at timestamptz NULL,
  starts_at timestamptz NULL,
  ends_at timestamptz NULL,
  completed_at timestamptz NULL,
  rejected_at timestamptz NULL,
  refunded_at timestamptz NULL,
  cancelled_at timestamptz NULL,
  rejection_reason text NULL,
  ops_notes text NULL,
  meta_campaign_id text NULL,
  meta_adset_id text NULL,
  meta_ad_ids text[] NULL,
  meta_effective_status text NULL,
  meta_review_feedback jsonb NULL,
  meta_last_synced_at timestamptz NULL,
  meta_spend_to_date_cad numeric(10,2) NOT NULL DEFAULT 0 CHECK (meta_spend_to_date_cad >= 0),
  unspent_choice text NULL CHECK (unspent_choice IS NULL OR unspent_choice IN ('extend', 'wallet')),
  refund_amount numeric(12,2) NULL CHECK (refund_amount IS NULL OR refund_amount >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT business_boosts_total_is_budget_plus_fee CHECK (total_amount = ad_budget_amount + fee_amount),
  CONSTRAINT business_boosts_ends_after_start CHECK (ends_at IS NULL OR starts_at IS NULL OR ends_at > starts_at)
);

CREATE TRIGGER set_public_business_boosts_updated_at
  BEFORE UPDATE ON public.business_boosts
  FOR EACH ROW EXECUTE FUNCTION public.set_current_timestamp_updated_at();

-- Business "my boosts" list (business_id = ?, newest first).
CREATE INDEX idx_business_boosts_business_created
  ON public.business_boosts (business_id, created_at DESC);
-- FK lookups / per-location history.
CREATE INDEX idx_business_boosts_location
  ON public.business_boosts (business_location_id, created_at DESC);
-- Ops queue and the review-status / insights crons only scan live statuses.
CREATE INDEX idx_business_boosts_live_status
  ON public.business_boosts (status, updated_at)
  WHERE status IN ('paid', 'in_review', 'submitted', 'in_meta_review', 'active');
-- Payment callbacks resolve the boost by reference; one boost per payment.
CREATE UNIQUE INDEX uq_business_boosts_payment_reference
  ON public.business_boosts (payment_reference) WHERE payment_reference IS NOT NULL;
-- Idempotency: one Meta campaign per boost, and campaign id lookups.
CREATE UNIQUE INDEX uq_business_boosts_meta_campaign
  ON public.business_boosts (meta_campaign_id) WHERE meta_campaign_id IS NOT NULL;

-- 4. Creatives (AI or business text, chosen photos, policy pre-check).
CREATE TABLE public.business_boost_creatives (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  boost_id uuid NOT NULL REFERENCES public.business_boosts(id) ON DELETE CASCADE,
  format text NOT NULL CHECK (format IN ('image', 'carousel')),
  language text NOT NULL CHECK (language IN ('fr', 'en')),
  headline text NOT NULL CHECK (char_length(headline) BETWEEN 1 AND 255),
  primary_text text NOT NULL CHECK (char_length(primary_text) BETWEEN 1 AND 2000),
  description text NULL CHECK (description IS NULL OR char_length(description) <= 255),
  call_to_action text NOT NULL DEFAULT 'ORDER_NOW' CHECK (call_to_action IN ('ORDER_NOW', 'SHOP_NOW', 'LEARN_MORE')),
  -- [{ inventory_id, item_name, image_url }], 1 for image, 2-10 for carousel. Never alcohol.
  media jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(media) = 'array'),
  source text NOT NULL DEFAULT 'ai' CHECK (source IN ('ai', 'business', 'ops')),
  is_selected boolean NOT NULL DEFAULT false,
  policy_status text NOT NULL DEFAULT 'pending' CHECK (policy_status IN ('pending', 'passed', 'flagged')),
  policy_check jsonb NULL,
  meta_creative_id text NULL,
  meta_ad_id text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER set_public_business_boost_creatives_updated_at
  BEFORE UPDATE ON public.business_boost_creatives
  FOR EACH ROW EXECUTE FUNCTION public.set_current_timestamp_updated_at();

CREATE INDEX idx_business_boost_creatives_boost
  ON public.business_boost_creatives (boost_id, created_at);

-- 5. Daily stats snapshots pulled from Meta Insights (one row per boost per day, upserted).
CREATE TABLE public.business_boost_stats_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  boost_id uuid NOT NULL REFERENCES public.business_boosts(id) ON DELETE CASCADE,
  snapshot_date date NOT NULL,
  impressions bigint NOT NULL DEFAULT 0 CHECK (impressions >= 0),
  reach bigint NOT NULL DEFAULT 0 CHECK (reach >= 0),
  clicks bigint NOT NULL DEFAULT 0 CHECK (clicks >= 0),
  link_clicks bigint NOT NULL DEFAULT 0 CHECK (link_clicks >= 0),
  ctr numeric(8,4) NOT NULL DEFAULT 0,
  spend_cad numeric(10,2) NOT NULL DEFAULT 0 CHECK (spend_cad >= 0),
  cpc_cad numeric(10,4) NULL,
  store_visits integer NOT NULL DEFAULT 0 CHECK (store_visits >= 0),
  attributed_orders integer NOT NULL DEFAULT 0 CHECK (attributed_orders >= 0),
  raw jsonb NULL,
  captured_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_business_boost_stats_day UNIQUE (boost_id, snapshot_date)
);
-- The unique constraint's index (boost_id, snapshot_date) backs the stats endpoint.

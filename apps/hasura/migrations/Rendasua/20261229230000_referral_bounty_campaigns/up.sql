-- Referral bounty campaigns: a time-boxed cash bonus per approved referred business.
-- Separate from (and on top of) the 10% net-profit referral commission.

CREATE TABLE public.referral_bounty_campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  country_code TEXT NOT NULL,
  timezone TEXT NOT NULL DEFAULT 'UTC',
  personas TEXT[] NOT NULL DEFAULT '{agent}',
  currency public.currency_enum NOT NULL,
  bounty_amount NUMERIC(18,2) NOT NULL,
  budget_amount NUMERIC(18,2) NOT NULL,
  committed_amount NUMERIC(18,2) NOT NULL DEFAULT 0,
  min_items INTEGER NOT NULL DEFAULT 5,
  max_bounties_per_referrer INTEGER,
  whatsapp_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  end_reason TEXT,
  push_title_en TEXT NOT NULL,
  push_body_en TEXT NOT NULL,
  push_title_fr TEXT NOT NULL,
  push_body_fr TEXT NOT NULL,
  business_push_title_en TEXT NOT NULL,
  business_push_body_en TEXT NOT NULL,
  business_push_title_fr TEXT NOT NULL,
  business_push_body_fr TEXT NOT NULL,
  launched_at TIMESTAMPTZ,
  launched_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  announced_at TIMESTAMPTZ,
  ended_at TIMESTAMPTZ,
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT referral_bounty_campaigns_window CHECK (ends_at > starts_at),
  CONSTRAINT referral_bounty_campaigns_persona CHECK (cardinality(personas) > 0 AND personas <@ ARRAY['agent', 'client', 'business']::text[]),
  CONSTRAINT referral_bounty_campaigns_status CHECK (status IN ('draft', 'launched', 'ended')),
  CONSTRAINT referral_bounty_campaigns_end_reason CHECK (end_reason IS NULL OR end_reason IN ('expired', 'budget_exhausted', 'stopped')),
  CONSTRAINT referral_bounty_campaigns_amounts CHECK (
    bounty_amount > 0 AND budget_amount >= bounty_amount
    AND committed_amount >= 0 AND committed_amount <= budget_amount
  ),
  CONSTRAINT referral_bounty_campaigns_limits CHECK (
    min_items >= 1 AND (max_bounties_per_referrer IS NULL OR max_bounties_per_referrer >= 1)
  )
);

COMMENT ON TABLE public.referral_bounty_campaigns IS
  'Admin-created referral bonus campaigns. committed_amount is reserved under a row lock and can never exceed budget_amount.';

-- One launched campaign per market, so a referral can only ever match one.
CREATE UNIQUE INDEX uq_referral_bounty_campaigns_live
  ON public.referral_bounty_campaigns (country_code) WHERE status = 'launched';
CREATE INDEX idx_referral_bounty_campaigns_created
  ON public.referral_bounty_campaigns (created_at DESC);

CREATE TABLE public.referral_bounties (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id UUID NOT NULL REFERENCES public.referral_bounty_campaigns(id) ON DELETE RESTRICT,
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE RESTRICT,
  business_owner_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  referrer_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  referrer_persona TEXT NOT NULL,
  agent_id UUID REFERENCES public.agents(id) ON DELETE RESTRICT,
  referrer_business_id UUID REFERENCES public.businesses(id) ON DELETE RESTRICT,
  amount NUMERIC(18,2) NOT NULL,
  currency public.currency_enum NOT NULL,
  status TEXT NOT NULL DEFAULT 'reserved',
  idempotency_key TEXT NOT NULL,
  identity_phones TEXT[] NOT NULL DEFAULT '{}',
  account_id UUID REFERENCES public.accounts(id) ON DELETE RESTRICT,
  payout_phone_e164 TEXT,
  mobile_payment_transaction_id UUID,
  payout_note TEXT,
  lease_until TIMESTAMPTZ,
  attempts INTEGER NOT NULL DEFAULT 0,
  qualified_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  credited_at TIMESTAMPTZ,
  payout_started_at TIMESTAMPTZ,
  settled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- One bounty per business, ever, across all campaigns.
  CONSTRAINT uq_referral_bounties_business UNIQUE (business_id),
  CONSTRAINT uq_referral_bounties_idempotency UNIQUE (idempotency_key),
  CONSTRAINT referral_bounties_not_self CHECK (business_owner_user_id <> referrer_user_id),
  CONSTRAINT referral_bounties_one_referrer CHECK (
    (referrer_persona = 'agent' AND agent_id IS NOT NULL AND referrer_business_id IS NULL)
    OR (referrer_persona = 'business' AND referrer_business_id IS NOT NULL AND agent_id IS NULL
        AND referrer_business_id <> business_id)
  ),
  CONSTRAINT referral_bounties_amount CHECK (amount > 0),
  CONSTRAINT referral_bounties_status CHECK (status IN ('reserved', 'credited', 'paying_out', 'payout_pending', 'paid', 'wallet'))
);

COMMENT ON TABLE public.referral_bounties IS
  'Qualified referral bounties. reserved -> credited (wallet) -> paying_out -> payout_pending -> paid, or wallet when the MoMo transfer is unavailable or fails.';

CREATE INDEX idx_referral_bounties_campaign_referrer
  ON public.referral_bounties (campaign_id, referrer_user_id);
CREATE INDEX idx_referral_bounties_referrer
  ON public.referral_bounties (referrer_user_id);
CREATE INDEX idx_referral_bounties_open
  ON public.referral_bounties (qualified_at) WHERE status NOT IN ('paid', 'wallet');
CREATE INDEX idx_referral_bounties_identity_phones
  ON public.referral_bounties USING GIN (identity_phones);

-- Decisions are kept apart from the older business_referral_reviews queue, which
-- support staff can use and which does not block reviewing one's own referral.
CREATE TABLE public.referral_bounty_reviews (
  campaign_id UUID NOT NULL REFERENCES public.referral_bounty_campaigns(id) ON DELETE CASCADE,
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  rejection_reason TEXT,
  reviewed_by_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (campaign_id, business_id),
  CONSTRAINT referral_bounty_reviews_status CHECK (status IN ('approved', 'rejected')),
  CONSTRAINT referral_bounty_reviews_reason CHECK (
    status <> 'rejected' OR length(trim(COALESCE(rejection_reason, ''))) > 0
  )
);

COMMENT ON TABLE public.referral_bounty_reviews IS
  'Admin decision per referred business in a campaign. Every bonus needs an approval here.';

CREATE INDEX idx_referral_bounty_reviews_business ON public.referral_bounty_reviews (business_id);

CREATE TABLE public.referral_bounty_notifications (
  campaign_id UUID NOT NULL REFERENCES public.referral_bounty_campaigns(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  persona TEXT NOT NULL,
  push_status TEXT NOT NULL DEFAULT 'pending',
  whatsapp_status TEXT NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (campaign_id, user_id)
);

COMMENT ON TABLE public.referral_bounty_notifications IS
  'Launch announcement ledger: at most one push and one WhatsApp per user per campaign.';

CREATE INDEX IF NOT EXISTS idx_businesses_referred_created
  ON public.businesses (created_at)
  WHERE referred_by_agent_id IS NOT NULL OR referred_by_business_id IS NOT NULL;

INSERT INTO public.message_types (id, comment) VALUES
  ('REFERRAL_BOUNTY_LAUNCHED', 'Referral bounty campaign launched'),
  ('REFERRAL_BOUNTY_PAID', 'Referral bounty paid or credited')
ON CONFLICT (id) DO NOTHING;

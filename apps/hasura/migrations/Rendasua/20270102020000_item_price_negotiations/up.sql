-- Phase 2: Item price negotiations (market + location + item eligibility, offers, 24h held prices)

-- 1. Business location default negotiability (non-restaurant locations only; enforced in backend)
ALTER TABLE public.business_locations
  ADD COLUMN IF NOT EXISTS negotiation_enabled BOOLEAN NOT NULL DEFAULT FALSE;

-- 2. Per-item negotiability override (NULL = inherit from business_location) and optional merchant floor
ALTER TABLE public.items
  ADD COLUMN IF NOT EXISTS negotiation_enabled BOOLEAN NULL DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS min_negotiable_price NUMERIC(12, 2) NULL DEFAULT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'items_min_negotiable_price_positive'
  ) THEN
    ALTER TABLE public.items
      ADD CONSTRAINT items_min_negotiable_price_positive
      CHECK (min_negotiable_price IS NULL OR min_negotiable_price > 0);
  END IF;
END $$;

-- 3. Extend item_conversation_messages.message_type CHECK constraint with 'price_expired'
ALTER TABLE public.item_conversation_messages
  DROP CONSTRAINT IF EXISTS item_conversation_messages_type_check;

ALTER TABLE public.item_conversation_messages
  ADD CONSTRAINT item_conversation_messages_type_check
  CHECK (message_type IN (
    'text',
    'inquiry_asked',
    'availability_confirmed',
    'availability_unavailable',
    'conversation_closed',
    'price_offer',
    'price_counter',
    'price_accepted',
    'price_rejected',
    'price_expired'
  ));

-- 4. Market-level (per-country) product setting in application_configurations (off by default)
INSERT INTO public.application_configurations (
  config_key, config_name, description, data_type, boolean_value, country_code,
  tags, status, version
) VALUES
  ('price_negotiation_enabled', 'Price Negotiation Enabled (Canada)', 'Enable client-merchant price negotiation for non-restaurant items in Canada.', 'boolean', FALSE, 'CA', ARRAY['negotiation', 'pricing', 'market'], 'active', 1),
  ('price_negotiation_enabled', 'Price Negotiation Enabled (Cameroon)', 'Enable client-merchant price negotiation for non-restaurant items in Cameroon.', 'boolean', FALSE, 'CM', ARRAY['negotiation', 'pricing', 'market'], 'active', 1),
  ('price_negotiation_enabled', 'Price Negotiation Enabled (Gabon)', 'Enable client-merchant price negotiation for non-restaurant items in Gabon.', 'boolean', FALSE, 'GA', ARRAY['negotiation', 'pricing', 'market'], 'active', 1),
  ('price_negotiation_enabled', 'Price Negotiation Enabled (Togo)', 'Enable client-merchant price negotiation for non-restaurant items in Togo.', 'boolean', FALSE, 'TG', ARRAY['negotiation', 'pricing', 'market'], 'active', 1),
  ('price_negotiation_enabled', 'Price Negotiation Enabled (Benin)', 'Enable client-merchant price negotiation for non-restaurant items in Benin.', 'boolean', FALSE, 'BJ', ARRAY['negotiation', 'pricing', 'market'], 'active', 1),
  ('price_negotiation_enabled', 'Price Negotiation Enabled (Côte d''Ivoire)', 'Enable client-merchant price negotiation for non-restaurant items in Côte d''Ivoire.', 'boolean', FALSE, 'CI', ARRAY['negotiation', 'pricing', 'market'], 'active', 1),
  ('price_negotiation_enabled', 'Price Negotiation Enabled (Congo)', 'Enable client-merchant price negotiation for non-restaurant items in Congo.', 'boolean', FALSE, 'CG', ARRAY['negotiation', 'pricing', 'market'], 'active', 1),
  ('price_negotiation_enabled', 'Price Negotiation Enabled (DR Congo)', 'Enable client-merchant price negotiation for non-restaurant items in DR Congo.', 'boolean', FALSE, 'CD', ARRAY['negotiation', 'pricing', 'market'], 'active', 1)
ON CONFLICT (config_key, country_code) DO NOTHING;

-- 5. Price negotiation offers within item conversations
CREATE TABLE IF NOT EXISTS public.item_price_offers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES public.item_conversations(id) ON DELETE CASCADE,
  business_inventory_id UUID NOT NULL REFERENCES public.business_inventory(id) ON DELETE CASCADE,
  item_id UUID NOT NULL REFERENCES public.items(id) ON DELETE CASCADE,
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  business_location_id UUID NOT NULL REFERENCES public.business_locations(id) ON DELETE CASCADE,
  client_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  merchant_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  currency TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1
    CONSTRAINT item_price_offers_quantity_positive CHECK (quantity >= 1),
  listed_unit_price NUMERIC(12, 2) NOT NULL
    CONSTRAINT item_price_offers_listed_price_positive CHECK (listed_unit_price > 0),
  current_amount NUMERIC(12, 2) NOT NULL
    CONSTRAINT item_price_offers_current_amount_positive CHECK (current_amount > 0),
  last_actor_role TEXT NOT NULL
    CONSTRAINT item_price_offers_last_actor_role_check CHECK (last_actor_role IN ('client', 'merchant')),
  counter_count INTEGER NOT NULL DEFAULT 0
    CONSTRAINT item_price_offers_counter_count_range CHECK (counter_count >= 0 AND counter_count <= 3),
  status TEXT NOT NULL DEFAULT 'pending'
    CONSTRAINT item_price_offers_status_check CHECK (
      status IN ('pending', 'countered', 'accepted', 'declined', 'auto_declined', 'expired')
    ),
  expires_at TIMESTAMPTZ NOT NULL,
  responded_at TIMESTAMPTZ NULL,
  accepted_at TIMESTAMPTZ NULL,
  declined_at TIMESTAMPTZ NULL,
  decline_reason TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enforce at most one open offer per client per business inventory item
CREATE UNIQUE INDEX IF NOT EXISTS uq_item_price_offers_one_open_per_client_item
  ON public.item_price_offers (client_user_id, business_inventory_id)
  WHERE status IN ('pending', 'countered');

CREATE INDEX IF NOT EXISTS idx_item_price_offers_conversation
  ON public.item_price_offers (conversation_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_item_price_offers_open_expiry
  ON public.item_price_offers (status, expires_at)
  WHERE status IN ('pending', 'countered');

CREATE INDEX IF NOT EXISTS idx_item_price_offers_client_daily
  ON public.item_price_offers (client_user_id, created_at DESC);

-- 6. Accepted negotiated prices held exclusively for that client and item for 24h
CREATE TABLE IF NOT EXISTS public.item_negotiated_prices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  offer_id UUID NOT NULL UNIQUE REFERENCES public.item_price_offers(id) ON DELETE CASCADE,
  conversation_id UUID NOT NULL REFERENCES public.item_conversations(id) ON DELETE CASCADE,
  business_inventory_id UUID NOT NULL REFERENCES public.business_inventory(id) ON DELETE CASCADE,
  item_id UUID NOT NULL REFERENCES public.items(id) ON DELETE CASCADE,
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  business_location_id UUID NOT NULL REFERENCES public.business_locations(id) ON DELETE CASCADE,
  client_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  merchant_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  agreed_unit_price NUMERIC(12, 2) NOT NULL
    CONSTRAINT item_negotiated_prices_agreed_price_positive CHECK (agreed_unit_price > 0),
  currency TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1
    CONSTRAINT item_negotiated_prices_quantity_positive CHECK (quantity >= 1),
  status TEXT NOT NULL DEFAULT 'active'
    CONSTRAINT item_negotiated_prices_status_check CHECK (
      status IN ('active', 'consumed', 'expired', 'cancelled')
    ),
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_order_id UUID NULL REFERENCES public.orders(id) ON DELETE SET NULL,
  consumed_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enforce at most one active held price per client per business inventory item
CREATE UNIQUE INDEX IF NOT EXISTS uq_item_negotiated_prices_one_active
  ON public.item_negotiated_prices (client_user_id, business_inventory_id)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_item_negotiated_prices_checkout_lookup
  ON public.item_negotiated_prices (client_user_id, business_inventory_id, status, expires_at)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_item_negotiated_prices_expiry
  ON public.item_negotiated_prices (status, expires_at)
  WHERE status = 'active';

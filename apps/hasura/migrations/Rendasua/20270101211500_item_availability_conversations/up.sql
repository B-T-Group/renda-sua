-- Phase 1: Item availability inquiries and controlled client-merchant conversations
-- Designed with an extensible message_type enum for Phase 2 price negotiations.

ALTER TABLE public.business_inventory
  ADD COLUMN IF NOT EXISTS availability_confirmed_at TIMESTAMPTZ NULL;

CREATE INDEX IF NOT EXISTS idx_business_inventory_availability_confirmed_at
  ON public.business_inventory (availability_confirmed_at DESC)
  WHERE availability_confirmed_at IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.item_conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_inventory_id UUID NOT NULL REFERENCES public.business_inventory(id) ON DELETE CASCADE,
  item_id UUID NOT NULL REFERENCES public.items(id) ON DELETE CASCADE,
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  business_location_id UUID NOT NULL REFERENCES public.business_locations(id) ON DELETE CASCADE,
  client_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  merchant_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  client_first_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open'
    CONSTRAINT item_conversations_status_check
    CHECK (status IN ('open', 'available', 'unavailable', 'closed')),
  inquiry_opened_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  first_merchant_reply_at TIMESTAMPTZ NULL,
  availability_confirmed_at TIMESTAMPTZ NULL,
  reminder_sent_at TIMESTAMPTZ NULL,
  closed_at TIMESTAMPTZ NULL,
  close_reason TEXT NULL,
  last_message_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_message_preview TEXT NULL,
  client_last_read_at TIMESTAMPTZ NULL,
  merchant_last_read_at TIMESTAMPTZ NULL,
  client_unread_count INTEGER NOT NULL DEFAULT 0
    CONSTRAINT item_conversations_client_unread_nonneg CHECK (client_unread_count >= 0),
  merchant_unread_count INTEGER NOT NULL DEFAULT 0
    CONSTRAINT item_conversations_merchant_unread_nonneg CHECK (merchant_unread_count >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT item_conversations_client_inventory_unique UNIQUE (client_user_id, business_inventory_id)
);

CREATE INDEX IF NOT EXISTS idx_item_conversations_client_inbox
  ON public.item_conversations (client_user_id, last_message_at DESC);

CREATE INDEX IF NOT EXISTS idx_item_conversations_merchant_inbox
  ON public.item_conversations (merchant_user_id, last_message_at DESC);

CREATE INDEX IF NOT EXISTS idx_item_conversations_business_response
  ON public.item_conversations (business_id, first_merchant_reply_at)
  WHERE first_merchant_reply_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_item_conversations_open_sla
  ON public.item_conversations (status, inquiry_opened_at)
  WHERE status = 'open';

CREATE INDEX IF NOT EXISTS idx_item_conversations_client_daily
  ON public.item_conversations (client_user_id, inquiry_opened_at DESC);

CREATE TABLE IF NOT EXISTS public.item_conversation_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES public.item_conversations(id) ON DELETE CASCADE,
  sender_user_id UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  sender_role TEXT NOT NULL
    CONSTRAINT item_conversation_messages_sender_role_check
    CHECK (sender_role IN ('client', 'merchant', 'system')),
  message_type TEXT NOT NULL DEFAULT 'text'
    CONSTRAINT item_conversation_messages_type_check
    CHECK (message_type IN (
      'text',
      'inquiry_asked',
      'availability_confirmed',
      'availability_unavailable',
      'conversation_closed',
      'price_offer',
      'price_counter',
      'price_accepted',
      'price_rejected'
    )),
  body TEXT NOT NULL,
  was_masked BOOLEAN NOT NULL DEFAULT FALSE,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_item_conversation_messages_conv_created
  ON public.item_conversation_messages (conversation_id, created_at ASC);

INSERT INTO public.entity_types (id, comment)
VALUES
  ('item_conversation', 'Client-merchant item availability conversation')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.message_types (id, comment)
VALUES
  ('ITEM_AVAILABILITY_INQUIRY', 'Client asked about item availability'),
  ('ITEM_AVAILABILITY_CONFIRMED', 'Merchant confirmed item is available'),
  ('ITEM_AVAILABILITY_UNAVAILABLE', 'Merchant marked item unavailable'),
  ('ITEM_AVAILABILITY_REMINDER', 'Reminder for merchant to answer an availability inquiry'),
  ('ITEM_AVAILABILITY_CLOSED', 'Availability inquiry auto-closed after 24 hours without reply'),
  ('ITEM_CONVERSATION_MESSAGE', 'New message in an item availability conversation')
ON CONFLICT (id) DO NOTHING;

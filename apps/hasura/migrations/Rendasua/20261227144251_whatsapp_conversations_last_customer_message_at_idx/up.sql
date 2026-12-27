-- Admin WhatsApp inbox tabs now split on the 24h customer-care window:
--   open   = status 'open' AND last_customer_message_at >= now() - 24h
--   closed = status 'closed' OR last_customer_message_at < now() - 24h
-- Both filter on last_customer_message_at (range), which had no index.
CREATE INDEX IF NOT EXISTS whatsapp_conversations_last_customer_message_at_idx
  ON public.whatsapp_conversations (last_customer_message_at DESC);

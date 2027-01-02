-- Rollback Phase 2: Item price negotiations

DROP TABLE IF EXISTS public.item_negotiated_prices;
DROP TABLE IF EXISTS public.item_price_offers;

DELETE FROM public.application_configurations
WHERE config_key = 'price_negotiation_enabled';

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
    'price_rejected'
  ));

ALTER TABLE public.items
  DROP CONSTRAINT IF EXISTS items_min_negotiable_price_positive,
  DROP COLUMN IF EXISTS min_negotiable_price,
  DROP COLUMN IF EXISTS negotiation_enabled;

ALTER TABLE public.business_locations
  DROP COLUMN IF EXISTS negotiation_enabled;

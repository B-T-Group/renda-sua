DELETE FROM public.message_types
WHERE id IN (
  'ITEM_AVAILABILITY_INQUIRY',
  'ITEM_AVAILABILITY_CONFIRMED',
  'ITEM_AVAILABILITY_UNAVAILABLE',
  'ITEM_AVAILABILITY_REMINDER',
  'ITEM_AVAILABILITY_CLOSED',
  'ITEM_CONVERSATION_MESSAGE'
);

DELETE FROM public.entity_types
WHERE id = 'item_conversation';

DROP TABLE IF EXISTS public.item_conversation_messages;
DROP TABLE IF EXISTS public.item_conversations;

DROP INDEX IF EXISTS public.idx_business_inventory_availability_confirmed_at;
ALTER TABLE public.business_inventory
  DROP COLUMN IF EXISTS availability_confirmed_at;

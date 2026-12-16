DELETE FROM public.message_types
WHERE id = 'ORDER_CLIENT_ARRIVED'
  AND NOT EXISTS (
    SELECT 1 FROM public.user_messages
    WHERE message_type = 'ORDER_CLIENT_ARRIVED'
  );

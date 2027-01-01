DROP TRIGGER IF EXISTS set_public_withdrawal_requests_updated_at ON public.withdrawal_requests;
DROP TABLE IF EXISTS public.withdrawal_requests;
DELETE FROM public.message_types
WHERE id IN (
  'WITHDRAWAL_REQUEST_PENDING',
  'WITHDRAWAL_REQUEST_APPROVED',
  'WITHDRAWAL_REQUEST_PAID',
  'WITHDRAWAL_REQUEST_REJECTED',
  'WITHDRAWAL_REQUEST_CANCELLED'
)
AND NOT EXISTS (
  SELECT 1 FROM public.user_messages m WHERE m.message_type = message_types.id
);

DROP INDEX IF EXISTS public.idx_failed_deliveries_seller_followup_open;
ALTER TABLE public.failed_deliveries
  DROP CONSTRAINT IF EXISTS failed_deliveries_seller_followup_state_check;
ALTER TABLE public.failed_deliveries
  DROP COLUMN IF EXISTS seller_followup_note,
  DROP COLUMN IF EXISTS seller_followup_state,
  DROP COLUMN IF EXISTS platform_refund_at,
  DROP COLUMN IF EXISTS platform_refund_amount;

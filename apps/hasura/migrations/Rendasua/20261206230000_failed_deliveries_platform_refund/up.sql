-- Failed delivery, seller already paid: the platform refunds the client from its own
-- account and ops follow up with the seller. This is the durable, listable record.
--
-- platform_refund_amount  what Rendasua refunded from its own account (0 when it did not).
-- platform_refund_at      when the platform-funded refund was recorded.
-- seller_followup_state   NULL = nothing to follow up; 'open' = ops must settle with the
--                         seller / recover the item; 'closed' = settled.
-- seller_followup_note    free text from ops when closing (or the system on a shortfall).
ALTER TABLE public.failed_deliveries
  ADD COLUMN IF NOT EXISTS platform_refund_amount numeric(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS platform_refund_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS seller_followup_state text NULL,
  ADD COLUMN IF NOT EXISTS seller_followup_note text NULL;

ALTER TABLE public.failed_deliveries
  DROP CONSTRAINT IF EXISTS failed_deliveries_seller_followup_state_check;
ALTER TABLE public.failed_deliveries
  ADD CONSTRAINT failed_deliveries_seller_followup_state_check
  CHECK (seller_followup_state IS NULL OR seller_followup_state IN ('open', 'closed'));

-- Admin queue: open follow-ups, oldest first. Tiny partial index (rows leave it when closed).
CREATE INDEX IF NOT EXISTS idx_failed_deliveries_seller_followup_open
  ON public.failed_deliveries (platform_refund_at)
  WHERE seller_followup_state = 'open';

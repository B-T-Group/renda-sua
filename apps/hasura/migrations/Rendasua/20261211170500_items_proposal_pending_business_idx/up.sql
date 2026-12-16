-- Review queue: items with an AI proposal waiting for the business, newest first.
CREATE INDEX IF NOT EXISTS idx_items_business_proposal_pending_updated
  ON public.items (business_id, updated_at DESC)
  WHERE moderation_status = 'proposal_pending';

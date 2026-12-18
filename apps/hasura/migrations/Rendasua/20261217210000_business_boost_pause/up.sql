-- Boost pause / resume (Samuel, 2026-12-17): the business or a superuser can pause and resume a
-- running boost while its budget is not exhausted; the boost ends only when the budget is spent.
-- Adds the 'paused' status and who/when paused it. Backend-only writes, as for every boost column.
ALTER TABLE public.business_boosts
  DROP CONSTRAINT IF EXISTS business_boosts_status_check;
ALTER TABLE public.business_boosts
  ADD CONSTRAINT business_boosts_status_check CHECK (status IN (
    'draft', 'pending_payment', 'paid', 'in_review', 'submitted', 'in_meta_review',
    'active', 'paused', 'completed', 'rejected', 'refunded', 'cancelled'
  ));

ALTER TABLE public.business_boosts
  ADD COLUMN IF NOT EXISTS paused_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS paused_by text NULL;

ALTER TABLE public.business_boosts
  DROP CONSTRAINT IF EXISTS business_boosts_paused_by_check;
ALTER TABLE public.business_boosts
  ADD CONSTRAINT business_boosts_paused_by_check
  CHECK (paused_by IS NULL OR paused_by IN ('business', 'superuser', 'system'));

COMMENT ON COLUMN public.business_boosts.paused_at IS 'When the boost was last paused (null when not paused)';
COMMENT ON COLUMN public.business_boosts.paused_by IS 'Who paused it: business, superuser, or system';

-- Ops queue and the review-status / insights crons scan live statuses, now including paused.
DROP INDEX IF EXISTS public.idx_business_boosts_live_status;
CREATE INDEX idx_business_boosts_live_status
  ON public.business_boosts (status, updated_at)
  WHERE status IN ('paid', 'in_review', 'submitted', 'in_meta_review', 'active', 'paused');

-- Paused boosts go back to active (their Meta campaign stays paused until resumed by hand).
UPDATE public.business_boosts SET status = 'active' WHERE status = 'paused';
DROP INDEX IF EXISTS public.idx_business_boosts_live_status;
CREATE INDEX idx_business_boosts_live_status
  ON public.business_boosts (status, updated_at)
  WHERE status IN ('paid', 'in_review', 'submitted', 'in_meta_review', 'active');
ALTER TABLE public.business_boosts DROP CONSTRAINT IF EXISTS business_boosts_paused_by_check;
ALTER TABLE public.business_boosts
  DROP COLUMN IF EXISTS paused_by,
  DROP COLUMN IF EXISTS paused_at;
ALTER TABLE public.business_boosts DROP CONSTRAINT IF EXISTS business_boosts_status_check;
ALTER TABLE public.business_boosts
  ADD CONSTRAINT business_boosts_status_check CHECK (status IN (
    'draft', 'pending_payment', 'paid', 'in_review', 'submitted', 'in_meta_review',
    'active', 'completed', 'rejected', 'refunded', 'cancelled'
  ));

DROP INDEX IF EXISTS public.idx_representative_commission_accruals_agent_currency_status;

UPDATE public.representative_commission_accruals
SET status = 'closed'
WHERE status = 'credited';

ALTER TABLE public.representative_commission_accruals
  DROP CONSTRAINT IF EXISTS representative_commission_accruals_status_check;

ALTER TABLE public.representative_commission_accruals
  ADD CONSTRAINT representative_commission_accruals_status_check
  CHECK (status IN ('open', 'closed', 'zeroed'));

ALTER TABLE public.representative_commission_accruals
  DROP COLUMN IF EXISTS credited_at,
  DROP COLUMN IF EXISTS commission_amount;

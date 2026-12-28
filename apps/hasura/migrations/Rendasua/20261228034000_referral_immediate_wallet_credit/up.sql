-- Credit 10% referring agent commission immediately on order completion
-- (no monthly wait until the 10th, no 10% 90-day holdback).
-- Historical statements and existing 90-day holds are preserved untouched.

ALTER TABLE public.representative_commission_accruals
  ADD COLUMN IF NOT EXISTS commission_amount numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS credited_at timestamptz NULL;

ALTER TABLE public.representative_commission_accruals
  DROP CONSTRAINT IF EXISTS representative_commission_accruals_status_check;

ALTER TABLE public.representative_commission_accruals
  ADD CONSTRAINT representative_commission_accruals_status_check
  CHECK (status IN ('open', 'closed', 'zeroed', 'credited'));

CREATE INDEX IF NOT EXISTS idx_representative_commission_accruals_agent_currency_status
  ON public.representative_commission_accruals (agent_id, currency, status);

UPDATE public.representative_commission_grids
SET hold_percent = 0,
    hold_days = 0
WHERE hold_percent IS DISTINCT FROM 0
   OR hold_days IS DISTINCT FROM 0;

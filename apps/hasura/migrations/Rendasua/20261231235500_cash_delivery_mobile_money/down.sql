SET LOCAL lock_timeout = '3s';
DROP TRIGGER IF EXISTS trg_guard_cash_delivery_against_received_momo ON public.orders;
DROP FUNCTION IF EXISTS public.guard_cash_delivery_against_received_momo();
DROP FUNCTION IF EXISTS public.complete_cash_delivery_with_momo(jsonb);
DROP INDEX IF EXISTS public.agent_cash_ledger_one_delivery_settlement_uidx;
ALTER TABLE public.agent_cash_ledger DROP CONSTRAINT IF EXISTS agent_cash_ledger_entry_type_check;
ALTER TABLE public.agent_cash_ledger ADD CONSTRAINT agent_cash_ledger_entry_type_check CHECK (
  entry_type IN (
    'delivery_owed',
    'remittance_received',
    'refusal_reimbursement',
    'reimbursement_paid',
    'manual_adjustment'
  )
);

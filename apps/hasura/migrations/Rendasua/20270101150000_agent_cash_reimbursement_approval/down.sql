DROP FUNCTION IF EXISTS public.reject_agent_cash_reimbursement(jsonb);
DROP FUNCTION IF EXISTS public.approve_agent_cash_reimbursement(jsonb);
DROP FUNCTION IF EXISTS public.request_failed_cash_delivery_reimbursement(jsonb);
DROP TABLE IF EXISTS public.agent_cash_reimbursements;
DROP FUNCTION IF EXISTS public.agent_cash_reimbursements_guard();

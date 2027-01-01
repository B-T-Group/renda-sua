DROP FUNCTION IF EXISTS public.reimburse_failed_cash_delivery(jsonb);
UPDATE public.delivery_failure_reasons SET is_active = false
WHERE reason_key = 'client_refused_to_pay';

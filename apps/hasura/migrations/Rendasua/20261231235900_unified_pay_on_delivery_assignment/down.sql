SET LOCAL lock_timeout = '3s';
DROP TRIGGER IF EXISTS trg_enforce_pay_on_delivery_internal_offer ON public.order_offers;
DROP FUNCTION IF EXISTS public.enforce_pay_on_delivery_internal_offer();
DROP TRIGGER IF EXISTS trg_enforce_pay_on_delivery_internal_agent ON public.orders;
DROP FUNCTION IF EXISTS public.enforce_pay_on_delivery_internal_agent();

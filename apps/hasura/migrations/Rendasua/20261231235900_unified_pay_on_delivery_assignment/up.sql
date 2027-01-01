-- Every assignment path, including offers, manual reassignment and dedicated dispatch,
-- must use an internal agent for unified pay-on-delivery orders.
-- Legacy orders stored as payment_method=pay_on_delivery are unchanged.
SET LOCAL lock_timeout = '3s';

CREATE OR REPLACE FUNCTION public.enforce_pay_on_delivery_internal_agent()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.payment_method = 'cash_at_delivery' THEN
    NEW.verified_agent_delivery := true;
    IF NEW.assigned_agent_id IS NOT NULL AND (
      TG_OP = 'INSERT'
      OR NEW.assigned_agent_id IS DISTINCT FROM OLD.assigned_agent_id
      OR OLD.payment_method IS DISTINCT FROM NEW.payment_method
    ) THEN
      IF NOT EXISTS (
        SELECT 1 FROM public.agents a
        WHERE a.id = NEW.assigned_agent_id AND a.is_internal IS TRUE
      ) THEN
        RAISE EXCEPTION 'CASH_AT_DELIVERY_INTERNAL_AGENT_REQUIRED: Only internal delivery agents can handle pay-on-delivery orders'
          USING ERRCODE = 'check_violation';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_pay_on_delivery_internal_agent ON public.orders;
CREATE TRIGGER trg_enforce_pay_on_delivery_internal_agent
BEFORE INSERT OR UPDATE OF assigned_agent_id, payment_method, verified_agent_delivery
ON public.orders
FOR EACH ROW
EXECUTE FUNCTION public.enforce_pay_on_delivery_internal_agent();

CREATE OR REPLACE FUNCTION public.enforce_pay_on_delivery_internal_offer()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.status::text IN ('offered', 'accepted') AND EXISTS (
    SELECT 1 FROM public.orders o
    WHERE o.id = NEW.order_id AND o.payment_method = 'cash_at_delivery'
  ) AND NOT EXISTS (
    SELECT 1 FROM public.agents a
    WHERE a.id = NEW.agent_id AND a.is_internal IS TRUE
  ) THEN
    RAISE EXCEPTION 'CASH_AT_DELIVERY_INTERNAL_AGENT_REQUIRED: Only internal delivery agents can receive pay-on-delivery offers'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_pay_on_delivery_internal_offer ON public.order_offers;
CREATE TRIGGER trg_enforce_pay_on_delivery_internal_offer
BEFORE INSERT OR UPDATE OF status, agent_id, order_id
ON public.order_offers
FOR EACH ROW
EXECUTE FUNCTION public.enforce_pay_on_delivery_internal_offer();

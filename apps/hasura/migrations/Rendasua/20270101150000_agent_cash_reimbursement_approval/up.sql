-- Failed Pay on Delivery: the agent's merchant cash advance is reimbursed only
-- after Rendasua (admin) approval. Marking the delivery failed opens one pending
-- reimbursement per order; approval credits the agent wallet exactly once.

CREATE TABLE IF NOT EXISTS public.agent_cash_reimbursements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL UNIQUE REFERENCES public.orders(id) ON DELETE RESTRICT,
  agent_id UUID NOT NULL REFERENCES public.agents(id) ON DELETE RESTRICT,
  agent_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  amount NUMERIC(14, 2) NOT NULL CHECK (amount > 0),
  currency TEXT NOT NULL,
  country_code TEXT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  notes TEXT NULL CHECK (notes IS NULL OR char_length(notes) <= 1000),
  requested_by_user_id UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ NULL,
  reviewed_by_user_id UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  rejection_reason TEXT NULL CHECK (rejection_reason IS NULL OR char_length(rejection_reason) <= 1000),
  credit_transaction_id UUID NULL REFERENCES public.account_transactions(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT agent_cash_reimbursements_rejected_reason CHECK (
    status <> 'rejected' OR (rejection_reason IS NOT NULL AND char_length(trim(rejection_reason)) >= 3)
  )
);

COMMENT ON TABLE public.agent_cash_reimbursements IS
  'Agent merchant-cash reimbursements for failed Pay on Delivery orders. One per order. pending -> approved (wallet credited once) | rejected (nothing credited). A rejected row is never reopened.';

CREATE INDEX IF NOT EXISTS idx_agent_cash_reimbursements_status_created
  ON public.agent_cash_reimbursements (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_agent_cash_reimbursements_agent_created
  ON public.agent_cash_reimbursements (agent_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_agent_cash_reimbursements_country_status
  ON public.agent_cash_reimbursements (country_code, status);

DROP TRIGGER IF EXISTS set_public_agent_cash_reimbursements_updated_at ON public.agent_cash_reimbursements;
CREATE TRIGGER set_public_agent_cash_reimbursements_updated_at
  BEFORE UPDATE ON public.agent_cash_reimbursements
  FOR EACH ROW
  EXECUTE FUNCTION set_current_timestamp_updated_at();

-- Status changes only pending -> approved | rejected. Terminal rows never change
-- status, so a rejected reimbursement cannot be reopened or approved later.
CREATE OR REPLACE FUNCTION public.agent_cash_reimbursements_guard()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.status <> 'pending' AND NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'agent_cash_reimbursement_final';
  END IF;
  IF NEW.order_id IS DISTINCT FROM OLD.order_id
     OR NEW.agent_id IS DISTINCT FROM OLD.agent_id
     OR NEW.amount IS DISTINCT FROM OLD.amount THEN
    RAISE EXCEPTION 'agent_cash_reimbursement_immutable';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_public_agent_cash_reimbursements ON public.agent_cash_reimbursements;
CREATE TRIGGER guard_public_agent_cash_reimbursements
  BEFORE UPDATE ON public.agent_cash_reimbursements
  FOR EACH ROW
  EXECUTE FUNCTION public.agent_cash_reimbursements_guard();

INSERT INTO public.message_types (id, comment)
VALUES
  ('AGENT_CASH_REIMBURSEMENT_PENDING', 'Agent cash reimbursement awaiting Rendasua review'),
  ('AGENT_CASH_REIMBURSEMENT_APPROVED', 'Agent cash reimbursement approved and credited'),
  ('AGENT_CASH_REIMBURSEMENT_REJECTED', 'Agent cash reimbursement rejected by Rendasua')
ON CONFLICT (id) DO NOTHING;

-- Opens (or returns) the single reimbursement for a failed Pay on Delivery order.
-- Never credits the wallet, except that an order already credited by the earlier
-- automatic flow is recorded as approved so it is never paid twice.
CREATE OR REPLACE FUNCTION public.request_failed_cash_delivery_reimbursement(p_args jsonb)
RETURNS SETOF public.agent_cash_reimbursements
LANGUAGE plpgsql
VOLATILE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_agent_user uuid;
  v_row public.agent_cash_reimbursements%ROWTYPE;
  v_credit public.account_transactions%ROWTYPE;
  v_currency text;
  v_amount numeric := (p_args->>'merchant_cash_paid')::numeric;
  v_country text;
BEGIN
  SELECT * INTO v_order FROM public.orders
   WHERE id = (p_args->>'order_id')::uuid FOR UPDATE;
  IF NOT FOUND OR v_order.payment_method IS DISTINCT FROM 'cash_at_delivery' THEN
    RAISE EXCEPTION 'cash_delivery_refusal_invalid_order';
  END IF;
  IF v_order.current_status::text <> 'failed'
     OR v_order.merchant_cash_paid_at IS NULL
     OR v_order.assigned_agent_id IS NULL
     OR v_order.assigned_agent_id IS DISTINCT FROM (p_args->>'agent_id')::uuid THEN
    RAISE EXCEPTION 'cash_delivery_refusal_invalid_state';
  END IF;

  SELECT user_id INTO v_agent_user FROM public.agents WHERE id = v_order.assigned_agent_id;
  IF v_agent_user IS NULL
     OR (v_order.merchant_cash_paid_by_user_id IS NOT NULL
         AND v_order.merchant_cash_paid_by_user_id <> v_agent_user) THEN
    RAISE EXCEPTION 'cash_delivery_refusal_different_paying_agent';
  END IF;

  -- One reimbursement per order, whatever its status (including rejected).
  SELECT * INTO v_row FROM public.agent_cash_reimbursements WHERE order_id = v_order.id;
  IF FOUND THEN
    RETURN NEXT v_row;
    RETURN;
  END IF;

  v_currency := upper(trim(coalesce(v_order.currency, 'XAF')));
  IF v_amount IS NULL OR v_amount <= 0 OR v_amount <> round(v_amount, 2) THEN
    RAISE EXCEPTION 'cash_delivery_refusal_invalid_amount';
  END IF;
  IF v_order.merchant_cash_amount IS NOT NULL
     AND round(v_order.merchant_cash_amount, CASE WHEN v_currency IN ('XAF','XOF','CDF') THEN 0 ELSE 2 END)
         IS DISTINCT FROM v_amount THEN
    RAISE EXCEPTION 'cash_delivery_refusal_amount_mismatch';
  END IF;

  v_country := upper(nullif(trim(coalesce(v_order.fulfillment_country, '')), ''));
  IF v_country IS NULL THEN
    SELECT upper(nullif(trim(a.country), '')) INTO v_country
      FROM public.business_locations bl
      JOIN public.addresses a ON a.id = bl.address_id
     WHERE bl.id = v_order.business_location_id;
  END IF;

  SELECT * INTO v_credit FROM public.account_transactions
   WHERE idempotency_key = 'cash-delivery-refusal-wallet:' || v_order.id::text;

  INSERT INTO public.agent_cash_reimbursements
    (order_id, agent_id, agent_user_id, amount, currency, country_code, status, notes,
     requested_by_user_id, reviewed_at, credit_transaction_id)
  VALUES (
    v_order.id, v_order.assigned_agent_id, v_agent_user, v_amount, v_currency, v_country,
    CASE WHEN v_credit.id IS NOT NULL THEN 'approved' ELSE 'pending' END,
    left(nullif(p_args->>'notes', ''), 1000),
    nullif(p_args->>'recorded_by_user_id', '')::uuid,
    CASE WHEN v_credit.id IS NOT NULL THEN now() ELSE NULL END,
    v_credit.id
  )
  ON CONFLICT (order_id) DO NOTHING
  RETURNING * INTO v_row;

  IF v_row.id IS NULL THEN
    SELECT * INTO v_row FROM public.agent_cash_reimbursements WHERE order_id = v_order.id;
  END IF;
  RETURN NEXT v_row;
  RETURN;
END;
$$;

-- Admin approval: locks the reimbursement, credits the agent wallet through the
-- existing once-per-order function, and marks it approved in the same transaction.
CREATE OR REPLACE FUNCTION public.approve_agent_cash_reimbursement(p_args jsonb)
RETURNS SETOF public.agent_cash_reimbursements
LANGUAGE plpgsql
VOLATILE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row public.agent_cash_reimbursements%ROWTYPE;
  v_credit public.account_transactions%ROWTYPE;
BEGIN
  SELECT * INTO v_row FROM public.agent_cash_reimbursements
   WHERE id = (p_args->>'id')::uuid FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'agent_cash_reimbursement_not_found';
  END IF;
  IF v_row.status = 'approved' THEN
    RETURN NEXT v_row;
    RETURN;
  END IF;
  IF v_row.status <> 'pending' THEN
    RAISE EXCEPTION 'agent_cash_reimbursement_not_pending';
  END IF;

  SELECT * INTO v_credit FROM public.reimburse_failed_cash_delivery(jsonb_build_object(
    'order_id', v_row.order_id,
    'agent_id', v_row.agent_id,
    'merchant_cash_paid', v_row.amount,
    'recorded_by_user_id', p_args->>'admin_user_id',
    'notes', 'Approved by Rendasua: merchant cash advance reimbursed for failed delivery'
  ));
  IF v_credit.id IS NULL THEN
    RAISE EXCEPTION 'cash_delivery_refusal_credit_failed';
  END IF;

  UPDATE public.agent_cash_reimbursements
     SET status = 'approved',
         reviewed_at = now(),
         reviewed_by_user_id = nullif(p_args->>'admin_user_id', '')::uuid,
         credit_transaction_id = v_credit.id
   WHERE id = v_row.id
  RETURNING * INTO v_row;
  RETURN NEXT v_row;
  RETURN;
END;
$$;

-- Admin rejection: nothing is credited. Only a pending reimbursement can be rejected.
CREATE OR REPLACE FUNCTION public.reject_agent_cash_reimbursement(p_args jsonb)
RETURNS SETOF public.agent_cash_reimbursements
LANGUAGE plpgsql
VOLATILE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row public.agent_cash_reimbursements%ROWTYPE;
  v_reason text := trim(coalesce(p_args->>'reason', ''));
BEGIN
  IF char_length(v_reason) < 3 OR char_length(v_reason) > 1000 THEN
    RAISE EXCEPTION 'agent_cash_reimbursement_reason_required';
  END IF;
  SELECT * INTO v_row FROM public.agent_cash_reimbursements
   WHERE id = (p_args->>'id')::uuid FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'agent_cash_reimbursement_not_found';
  END IF;
  IF v_row.status = 'rejected' THEN
    RETURN NEXT v_row;
    RETURN;
  END IF;
  IF v_row.status <> 'pending' THEN
    RAISE EXCEPTION 'agent_cash_reimbursement_not_pending';
  END IF;
  -- Defensive: never reject something that was already credited.
  IF EXISTS (SELECT 1 FROM public.account_transactions
              WHERE idempotency_key = 'cash-delivery-refusal-wallet:' || v_row.order_id::text) THEN
    RAISE EXCEPTION 'agent_cash_reimbursement_already_credited';
  END IF;

  UPDATE public.agent_cash_reimbursements
     SET status = 'rejected',
         reviewed_at = now(),
         reviewed_by_user_id = nullif(p_args->>'admin_user_id', '')::uuid,
         rejection_reason = v_reason
   WHERE id = v_row.id
  RETURNING * INTO v_row;
  RETURN NEXT v_row;
  RETURN;
END;
$$;

-- Reimbursements credited automatically before this change are recorded as approved.
INSERT INTO public.agent_cash_reimbursements
  (order_id, agent_id, agent_user_id, amount, currency, country_code, status, reviewed_at, credit_transaction_id, notes)
SELECT o.id, o.assigned_agent_id, a.user_id, t.amount, upper(trim(coalesce(o.currency, 'XAF'))),
       upper(nullif(trim(coalesce(o.fulfillment_country, '')), '')),
       'approved', t.created_at, t.id,
       'Credited automatically before reimbursements required Rendasua approval'
  FROM public.account_transactions t
  JOIN public.orders o ON t.idempotency_key = 'cash-delivery-refusal-wallet:' || o.id::text
  JOIN public.agents a ON a.id = o.assigned_agent_id
 WHERE t.amount > 0
ON CONFLICT (order_id) DO NOTHING;

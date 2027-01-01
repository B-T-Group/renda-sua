-- Report a problem: distinct reason for a client who refused to pay.
INSERT INTO public.delivery_failure_reasons (reason_key, reason_en, reason_fr, sort_order)
VALUES ('client_refused_to_pay', 'Client refused to pay', 'Client a refusé de payer', 10)
ON CONFLICT (reason_key) DO NOTHING;

-- Failed Pay on Delivery: reimburse the agent's merchant cash advance to the agent's
-- personal wallet, funded by Rendasua HQ. Atomic and once per order.
CREATE OR REPLACE FUNCTION public.reimburse_failed_cash_delivery(p_args jsonb)
RETURNS SETOF public.account_transactions
LANGUAGE plpgsql
VOLATILE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_agent_user uuid;
  v_hq_user uuid;
  v_hq_count integer;
  v_agent_account public.accounts%ROWTYPE;
  v_hq_account public.accounts%ROWTYPE;
  v_credit public.account_transactions%ROWTYPE;
  v_ledger public.agent_cash_ledger%ROWTYPE;
  v_currency text;
  v_amount numeric := (p_args->>'merchant_cash_paid')::numeric;
  v_credit_key text := 'cash-delivery-refusal-wallet:' || (p_args->>'order_id');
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

  SELECT * INTO v_credit FROM public.account_transactions
   WHERE idempotency_key = v_credit_key;
  IF FOUND THEN
    RETURN NEXT v_credit;
    RETURN;
  END IF;

  IF v_order.payment_status = 'paid' OR v_order.cash_collected_at IS NOT NULL
     OR EXISTS (
       SELECT 1 FROM public.agent_cash_ledger
        WHERE order_id = v_order.id
          AND entry_type IN ('delivery_owed', 'mobile_payment_credit')
     ) THEN
    RAISE EXCEPTION 'cash_delivery_refusal_already_settled';
  END IF;

  SELECT * INTO v_ledger FROM public.agent_cash_ledger
   WHERE idempotency_key = 'cash_delivery_refusal:' || v_order.id::text;
  IF FOUND THEN
    -- Older reimbursement: only a cash-ledger adjustment, which ops may already
    -- have paid off platform. Do not pay it again automatically.
    RAISE EXCEPTION 'cash_delivery_refusal_legacy_ledger_requires_review';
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

  SELECT count(*), (array_agg(id))[1] INTO v_hq_count, v_hq_user
    FROM public.users WHERE email = 'hq@rendasua.com';
  IF v_hq_count <> 1 OR v_hq_user = v_agent_user THEN
    RAISE EXCEPTION 'cash_delivery_refusal_hq_account_missing';
  END IF;

  -- A personal wallet is required to receive the reimbursement.
  INSERT INTO public.accounts (user_id, currency)
  SELECT u, v_currency::currency_enum
    FROM unnest(ARRAY[v_hq_user, v_agent_user]) AS u
   ORDER BY u
  ON CONFLICT (user_id, currency) WHERE business_location_id IS NULL DO NOTHING;

  PERFORM 1 FROM public.accounts
   WHERE user_id IN (v_agent_user, v_hq_user)
     AND currency = v_currency::currency_enum
     AND business_location_id IS NULL
   ORDER BY id
   FOR UPDATE;

  SELECT * INTO v_agent_account FROM public.accounts
   WHERE user_id = v_agent_user AND currency = v_currency::currency_enum
     AND business_location_id IS NULL;
  SELECT * INTO v_hq_account FROM public.accounts
   WHERE user_id = v_hq_user AND currency = v_currency::currency_enum
     AND business_location_id IS NULL;
  IF v_agent_account.id IS NULL OR v_hq_account.id IS NULL THEN
    RAISE EXCEPTION 'cash_delivery_refusal_wallet_missing';
  END IF;

  -- Rendasua always covers refusals, even if HQ goes negative (as with other
  -- platform-funded failed-delivery refunds).
  UPDATE public.accounts
     SET available_balance = available_balance - v_amount, updated_at = now()
   WHERE id = v_hq_account.id;
  INSERT INTO public.account_transactions
    (account_id, amount, transaction_type, memo, reference_id, idempotency_key)
  VALUES (
    v_hq_account.id, v_amount, 'payment',
    'Rendasua funded agent reimbursement for failed delivery order ' || v_order.order_number,
    v_order.id, 'cash-delivery-refusal-hq:' || v_order.id::text
  );

  UPDATE public.accounts
     SET available_balance = available_balance + v_amount, updated_at = now()
   WHERE id = v_agent_account.id;
  INSERT INTO public.account_transactions
    (account_id, amount, transaction_type, memo, reference_id, idempotency_key)
  VALUES (
    v_agent_account.id, v_amount, 'refund',
    'Cash advance reimbursed for failed delivery order ' || v_order.order_number,
    v_order.id, v_credit_key
  ) RETURNING * INTO v_credit;

  INSERT INTO public.agent_cash_ledger
    (agent_id, order_id, currency, entry_type, amount, client_cash_collected,
     merchant_cash_paid, agent_delivery_pay, idempotency_key, notes, recorded_by_user_id)
  VALUES (
    v_order.assigned_agent_id, v_order.id, v_currency, 'refusal_reimbursement', -v_amount, 0,
    v_amount, 0, 'cash_delivery_refusal:' || v_order.id::text,
    coalesce(nullif(p_args->>'notes', ''), 'Client refusal / no-show on Cash at Delivery — Rendasua covers merchant cash paid by agent'),
    nullif(p_args->>'recorded_by_user_id', '')::uuid
  );

  -- Settled immediately into the wallet, so ops must not also pay this off platform.
  INSERT INTO public.agent_cash_ledger
    (agent_id, order_id, currency, entry_type, amount, client_cash_collected,
     merchant_cash_paid, idempotency_key, reference, notes, recorded_by_user_id)
  VALUES (
    v_order.assigned_agent_id, v_order.id, v_currency, 'reimbursement_paid', v_amount, 0,
    0, 'cash_delivery_refusal_wallet:' || v_order.id::text, v_credit.id::text,
    'Refusal reimbursement credited to agent Rendasua wallet',
    nullif(p_args->>'recorded_by_user_id', '')::uuid
  );

  RETURN NEXT v_credit;
  RETURN;
END;
$$;

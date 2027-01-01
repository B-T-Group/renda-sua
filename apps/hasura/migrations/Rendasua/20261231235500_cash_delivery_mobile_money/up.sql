-- Atomic Mobile Money completion for Cash at Delivery orders.
-- The merchant was already paid in cash by the agent at pickup: never pay the merchant here.
SET LOCAL lock_timeout = '3s';

ALTER TABLE public.agent_cash_ledger DROP CONSTRAINT IF EXISTS agent_cash_ledger_entry_type_check;
ALTER TABLE public.agent_cash_ledger ADD CONSTRAINT agent_cash_ledger_entry_type_check CHECK (
  entry_type IN (
    'delivery_owed',
    'remittance_received',
    'refusal_reimbursement',
    'reimbursement_paid',
    'manual_adjustment',
    'mobile_payment_credit'
  )
);

-- One delivery settlement per order, whichever way the client paid.
CREATE UNIQUE INDEX IF NOT EXISTS agent_cash_ledger_one_delivery_settlement_uidx
  ON public.agent_cash_ledger (order_id)
  WHERE order_id IS NOT NULL AND entry_type IN ('delivery_owed', 'mobile_payment_credit');

CREATE OR REPLACE FUNCTION public.complete_cash_delivery_with_momo(p_args jsonb)
RETURNS SETOF public.account_transactions
LANGUAGE plpgsql
VOLATILE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_tx public.mobile_payment_transactions%ROWTYPE;
  v_deposit public.account_transactions%ROWTYPE;
  v_prior public.account_transactions%ROWTYPE;
  v_client public.accounts%ROWTYPE;
  v_hq public.accounts%ROWTYPE;
  v_result public.account_transactions%ROWTYPE;
  v_agent_user uuid;
  v_internal boolean;
  v_client_user uuid;
  v_now timestamptz := now();
  v_merchant numeric;
  v_delivery numeric := (p_args->>'agent_delivery_pay')::numeric;
  v_credit numeric;
  v_hq_id uuid := (p_args->>'hq_account_id')::uuid;
BEGIN
  SELECT * INTO v_order FROM public.orders
   WHERE id = (p_args->>'order_id')::uuid FOR UPDATE;
  IF NOT FOUND OR v_order.payment_method IS DISTINCT FROM 'cash_at_delivery' THEN
    RAISE EXCEPTION 'cash_delivery_momo_invalid_order';
  END IF;

  SELECT * INTO v_tx FROM public.mobile_payment_transactions
   WHERE id = (p_args->>'transaction_id')::uuid;
  IF NOT FOUND
     OR v_tx.payment_entity::text IS DISTINCT FROM 'order'
     OR v_tx.entity_id IS DISTINCT FROM v_order.order_number::text
     OR v_tx.transaction_type::text IS DISTINCT FROM 'PAYMENT'
     OR v_tx.payment_method IS DISTINCT FROM 'mobile_money'
     OR v_tx.description IS DISTINCT FROM ('order ' || v_order.order_number || ' (pay at delivery)')
  THEN
    RAISE EXCEPTION 'cash_delivery_momo_invalid_transaction';
  END IF;

  -- The callback processor credits the client wallet only after verifying provider success.
  SELECT * INTO v_deposit FROM public.account_transactions
   WHERE idempotency_key = 'momo-deposit:' || v_tx.id::text;
  IF NOT FOUND
     OR v_deposit.account_id IS DISTINCT FROM v_tx.account_id
     OR v_deposit.transaction_type::text <> 'deposit'
     OR v_deposit.amount IS DISTINCT FROM v_tx.amount
     OR v_deposit.reference_id IS DISTINCT FROM v_tx.id
  THEN
    RAISE EXCEPTION 'cash_delivery_momo_payment_not_credited';
  END IF;

  SELECT * INTO v_prior FROM public.account_transactions
   WHERE idempotency_key = 'cash-delivery-momo-payment:' || v_order.id::text;
  IF FOUND THEN
    IF v_order.delivery_confirmation_method = 'agent_momo_delivery'
       AND EXISTS (
         SELECT 1 FROM public.account_transactions h
          WHERE h.idempotency_key = 'cash-delivery-momo-hq:' || v_order.id::text
            AND h.memo = 'Mobile Money received for Cash at Delivery order ' || v_order.order_number || ' - ' || v_tx.id::text
       )
    THEN
      v_result := v_prior;
      v_result.memo := 'replay';
      RETURN NEXT v_result;
      RETURN;
    END IF;
    v_result := NULL;
    v_result.id := v_tx.id;
    v_result.reference_id := v_order.id;
    v_result.memo := 'duplicate';
    RETURN NEXT v_result;
    RETURN;
  END IF;

  IF v_order.current_status::text IN ('complete','cancelled','failed','refunded')
     OR v_order.current_status::text LIKE 'refund%'
     OR v_order.payment_status = 'paid'
     OR v_order.cash_collected_at IS NOT NULL
  THEN
    -- Already paid in cash or closed: the credited Mobile Money stays in the client wallet.
    v_result := NULL;
    v_result.id := v_tx.id;
    v_result.reference_id := v_order.id;
    v_result.memo := 'duplicate';
    RETURN NEXT v_result;
    RETURN;
  END IF;

  IF v_order.current_status::text NOT IN ('out_for_delivery','awaiting_client_confirmation') THEN
    RAISE EXCEPTION 'cash_delivery_momo_invalid_status';
  END IF;
  IF v_order.merchant_cash_paid_at IS NULL OR v_order.assigned_agent_id IS NULL THEN
    RAISE EXCEPTION 'cash_delivery_momo_merchant_cash_missing';
  END IF;
  IF v_order.assigned_agent_id IS DISTINCT FROM (p_args->>'agent_id')::uuid THEN
    RAISE EXCEPTION 'cash_delivery_momo_agent_changed';
  END IF;
  SELECT user_id, is_internal INTO v_agent_user, v_internal
    FROM public.agents WHERE id = v_order.assigned_agent_id;
  IF NOT FOUND OR v_internal IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'cash_delivery_momo_invalid_agent';
  END IF;
  IF v_order.merchant_cash_paid_by_user_id IS NOT NULL
     AND v_order.merchant_cash_paid_by_user_id <> v_agent_user THEN
    RAISE EXCEPTION 'cash_delivery_momo_different_paying_agent';
  END IF;

  IF v_order.total_amount IS NULL OR v_order.total_amount <= 0
     OR v_tx.amount IS DISTINCT FROM v_order.total_amount
     OR upper(trim(v_tx.currency::text)) IS DISTINCT FROM upper(trim(v_order.currency::text))
     OR (COALESCE(v_order.deposit_amount, 0) > 0 AND v_order.deposit_status::text IN ('paid','applied'))
     OR v_tx.error_code = 'DUPLICATE_PAYMENT_CREDITED'
  THEN
    RAISE EXCEPTION 'cash_delivery_momo_amount_mismatch';
  END IF;

  v_merchant := (p_args->>'merchant_cash_paid')::numeric;
  IF v_merchant IS NULL OR v_merchant < 0 OR v_delivery IS NULL OR v_delivery < 0 THEN
    RAISE EXCEPTION 'cash_delivery_momo_invalid_breakdown';
  END IF;
  IF v_order.merchant_cash_amount IS NOT NULL
     AND round(v_order.merchant_cash_amount, 0) IS DISTINCT FROM v_merchant
     AND upper(v_order.currency::text) IN ('XAF','XOF') THEN
    RAISE EXCEPTION 'cash_delivery_momo_merchant_amount_changed';
  END IF;
  IF v_order.merchant_cash_amount IS NOT NULL
     AND upper(v_order.currency::text) NOT IN ('XAF','XOF')
     AND round(v_order.merchant_cash_amount, 2) IS DISTINCT FROM v_merchant THEN
    RAISE EXCEPTION 'cash_delivery_momo_merchant_amount_changed';
  END IF;

  SELECT user_id INTO v_client_user FROM public.clients WHERE id = v_order.client_id;

  PERFORM 1 FROM public.accounts
   WHERE id IN (v_tx.account_id, v_hq_id)
   ORDER BY id FOR UPDATE;
  SELECT * INTO v_client FROM public.accounts WHERE id = v_tx.account_id;
  SELECT * INTO v_hq FROM public.accounts WHERE id = v_hq_id;
  IF v_client.id IS NULL OR v_client.user_id IS DISTINCT FROM v_client_user
     OR upper(v_client.currency::text) IS DISTINCT FROM upper(trim(v_order.currency::text)) THEN
    RAISE EXCEPTION 'cash_delivery_momo_invalid_client_account';
  END IF;
  IF v_hq.id IS NULL OR v_hq.id = v_client.id
     OR upper(v_hq.currency::text) IS DISTINCT FROM upper(trim(v_order.currency::text))
     OR NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = v_hq.user_id AND u.email = 'hq@rendasua.com')
  THEN
    RAISE EXCEPTION 'cash_delivery_momo_invalid_hq_account';
  END IF;
  IF v_client.available_balance < v_tx.amount THEN
    RAISE EXCEPTION 'cash_delivery_momo_insufficient_client_balance';
  END IF;

  UPDATE public.orders
     SET current_status = 'complete',
         payment_status = 'paid',
         payment_source = 'mobile_payment',
         payer_payment_rail = 'mobile_money',
         delivery_confirmation_method = 'agent_momo_delivery',
         delivered_at = v_now,
         completed_at = v_now,
         client_confirmed_at = v_now,
         updated_at = v_now
   WHERE id = v_order.id;

  UPDATE public.accounts
     SET available_balance = available_balance - v_tx.amount, updated_at = v_now
   WHERE id = v_client.id;
  INSERT INTO public.account_transactions
    (account_id, amount, transaction_type, memo, reference_id, idempotency_key)
  VALUES (
    v_client.id, v_tx.amount, 'payment',
    'Mobile Money payment for Cash at Delivery order ' || v_order.order_number,
    v_order.id, 'cash-delivery-momo-payment:' || v_order.id::text
  ) RETURNING * INTO v_result;

  -- Rendasua holds the whole payment and owes the agent through agent_cash_ledger.
  UPDATE public.accounts
     SET available_balance = available_balance + v_tx.amount, updated_at = v_now
   WHERE id = v_hq.id;
  INSERT INTO public.account_transactions
    (account_id, amount, transaction_type, memo, reference_id, idempotency_key)
  VALUES (
    v_hq.id, v_tx.amount, 'deposit',
    'Mobile Money received for Cash at Delivery order ' || v_order.order_number || ' - ' || v_tx.id::text,
    v_order.id, 'cash-delivery-momo-hq:' || v_order.id::text
  );

  v_credit := v_merchant + v_delivery;
  IF v_credit > 0 THEN
    INSERT INTO public.agent_cash_ledger (
      agent_id, order_id, currency, entry_type, amount,
      client_cash_collected, merchant_cash_paid, agent_delivery_pay,
      rendasua_commission, rendasua_service_fee, rendasua_delivery_share,
      platform_tax_amount, idempotency_key, reference, notes
    ) VALUES (
      v_order.assigned_agent_id, v_order.id, upper(trim(v_order.currency::text)),
      'mobile_payment_credit', -v_credit,
      0, v_merchant, v_delivery,
      (p_args->>'rendasua_commission')::numeric,
      (p_args->>'rendasua_service_fee')::numeric,
      (p_args->>'rendasua_delivery_share')::numeric,
      (p_args->>'platform_tax_amount')::numeric,
      'cash_delivery_momo:' || v_order.id::text,
      v_tx.reference,
      'Client paid Cash at Delivery by Mobile Money - Rendasua owes agent merchant cash advanced plus delivery pay'
    );
  END IF;

  v_result.memo := 'completed';
  RETURN NEXT v_result;
  RETURN;
END;
$$;

-- Cash cannot complete an order after a Mobile Money payment was already credited.
CREATE OR REPLACE FUNCTION public.guard_cash_delivery_against_received_momo()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF EXISTS (
    SELECT 1
      FROM public.mobile_payment_transactions m
      JOIN public.account_transactions a
        ON a.idempotency_key = 'momo-deposit:' || m.id::text
     WHERE m.entity_id = NEW.order_number::text
       AND m.payment_entity = 'order'
       AND m.transaction_type = 'PAYMENT'
  ) THEN
    RAISE EXCEPTION 'CASH_AT_DELIVERY_MOBILE_PAYMENT_RECEIVED';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_cash_delivery_against_received_momo ON public.orders;
CREATE TRIGGER trg_guard_cash_delivery_against_received_momo
  BEFORE UPDATE ON public.orders
  FOR EACH ROW
  WHEN (
    NEW.payment_method = 'cash_at_delivery'
    AND NEW.delivery_confirmation_method = 'agent_cash_delivery'
    AND OLD.delivery_confirmation_method IS DISTINCT FROM 'agent_cash_delivery'
  )
  EXECUTE FUNCTION public.guard_cash_delivery_against_received_momo();

-- Stripe auto-payout retry/sweep: indexes for the new backend queries (no new table, no flag).
-- 1. Hourly retry lists payout-ready Connect accounts.
CREATE INDEX IF NOT EXISTS idx_stripe_connect_accounts_payout_ready
    ON public.stripe_connect_accounts(user_id)
    WHERE charges_enabled AND payouts_enabled;

-- 2. Hourly retry: recent failures (backoff) and interrupted pending payouts,
--    filtered by payment_entity = 'auto_payout', status and created_at.
--    (Per-wallet alert dedupe uses idx_stripe_payment_transactions_entity_status.)
CREATE INDEX IF NOT EXISTS idx_stripe_payment_transactions_entity_status_created
    ON public.stripe_payment_transactions(payment_entity, status, created_at);

-- 3. Eligible wallets: accounts by user_id with a positive balance.
CREATE INDEX IF NOT EXISTS idx_accounts_user_positive_available
    ON public.accounts(user_id)
    WHERE available_balance > 0;

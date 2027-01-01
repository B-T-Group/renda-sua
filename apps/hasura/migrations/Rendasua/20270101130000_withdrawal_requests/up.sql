-- Manual wallet withdrawal requests for markets without an automated payout
-- (no active Mobile Money payout and not on the Stripe rail). Funds are reserved
-- with the existing wallet hold (available -> withheld) when the request is
-- created, released on reject/cancel, and captured (withheld debited, ledger
-- 'withdrawal' row) when an admin marks the request paid.

CREATE TABLE IF NOT EXISTS public.withdrawal_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE RESTRICT,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  amount NUMERIC(14, 2) NOT NULL CHECK (amount > 0),
  currency TEXT NOT NULL,
  country_code TEXT NULL,
  payout_method TEXT NOT NULL CHECK (
    payout_method IN ('bank_transfer', 'cash_pickup', 'mobile_wallet', 'other')
  ),
  payout_details TEXT NOT NULL CHECK (char_length(payout_details) BETWEEN 3 AND 500),
  note TEXT NULL CHECK (note IS NULL OR char_length(note) <= 500),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (
    status IN ('pending', 'approved', 'paid', 'rejected', 'cancelled')
  ),
  idempotency_key TEXT NULL,
  approved_at TIMESTAMPTZ NULL,
  approved_by_user_id UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  paid_at TIMESTAMPTZ NULL,
  paid_by_user_id UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  payment_reference TEXT NULL CHECK (payment_reference IS NULL OR char_length(payment_reference) <= 200),
  admin_note TEXT NULL CHECK (admin_note IS NULL OR char_length(admin_note) <= 1000),
  rejected_at TIMESTAMPTZ NULL,
  rejected_by_user_id UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  rejection_reason TEXT NULL CHECK (rejection_reason IS NULL OR char_length(rejection_reason) <= 1000),
  cancelled_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.withdrawal_requests IS
  'Manual wallet withdrawal requests processed by admins in markets without an automated Mobile Money or Stripe payout. Amount is reserved (wallet hold) while pending/approved.';

CREATE UNIQUE INDEX IF NOT EXISTS withdrawal_requests_user_idempotency_key
  ON public.withdrawal_requests (user_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_withdrawal_requests_user_created
  ON public.withdrawal_requests (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_withdrawal_requests_account_status
  ON public.withdrawal_requests (account_id, status);

CREATE INDEX IF NOT EXISTS idx_withdrawal_requests_status_created
  ON public.withdrawal_requests (status, created_at DESC);

DROP TRIGGER IF EXISTS set_public_withdrawal_requests_updated_at ON public.withdrawal_requests;
CREATE TRIGGER set_public_withdrawal_requests_updated_at
  BEFORE UPDATE ON public.withdrawal_requests
  FOR EACH ROW
  EXECUTE FUNCTION set_current_timestamp_updated_at();

INSERT INTO public.message_types (id, comment)
VALUES
  ('WITHDRAWAL_REQUEST_PENDING', 'Manual withdrawal request received'),
  ('WITHDRAWAL_REQUEST_APPROVED', 'Manual withdrawal request approved by an admin'),
  ('WITHDRAWAL_REQUEST_PAID', 'Manual withdrawal request paid by an admin'),
  ('WITHDRAWAL_REQUEST_REJECTED', 'Manual withdrawal request rejected by an admin'),
  ('WITHDRAWAL_REQUEST_CANCELLED', 'Manual withdrawal request cancelled')
ON CONFLICT (id) DO NOTHING;

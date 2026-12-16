-- Switch-to-pickup commission refund: report the lower commission tax to Stripe Tax.
--
-- When a paid delivery order switches to store pickup (dispatch found no agent) the commission
-- is repriced at the pickup rate and the client gets the difference (plus its tax) back in the
-- Rendasua wallet. For Stripe Tax orders the Stripe tax transaction still carries the old
-- amounts, so the difference is reversed there (partial flat-amount reversal, ledger row
-- 'pickup-switch-<orderId>' in order_tax_reversals).
--
-- These two columns record WHAT the switch took off the order, in minor units, so the reversal
-- can be retried (reconciler / admin endpoint) or applied when an estimated snapshot is finally
-- finalized. NULL = no pickup switch adjustment. Written once per order.
-- Additive, nullable, no default: no table rewrite, no impact on payouts or refunds.
SET LOCAL lock_timeout = '5s';

ALTER TABLE public.order_tax_snapshots
  ADD COLUMN IF NOT EXISTS pickup_switch_adjustment_minor bigint
    CHECK (pickup_switch_adjustment_minor IS NULL OR pickup_switch_adjustment_minor > 0),
  ADD COLUMN IF NOT EXISTS pickup_switch_tax_adjustment_minor bigint
    CHECK (pickup_switch_tax_adjustment_minor IS NULL OR pickup_switch_tax_adjustment_minor >= 0);

COMMENT ON COLUMN public.order_tax_snapshots.pickup_switch_adjustment_minor IS
  'Tax-inclusive amount (commission difference + its tax, minor units) the switch to pickup took off the order. Reversed in Stripe Tax once (order_tax_reversals.stripe_refund_id = pickup-switch-<orderId>).';
COMMENT ON COLUMN public.order_tax_snapshots.pickup_switch_tax_adjustment_minor IS
  'The tax part of pickup_switch_adjustment_minor (minor units).';

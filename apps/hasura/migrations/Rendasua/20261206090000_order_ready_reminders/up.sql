SET LOCAL lock_timeout = '5s';

-- "Is order X ready?" reminders to the business for scheduled (slot) orders:
-- one at pickup time - 30 min (kind 30) and one at pickup time - 15 min (kind 15).
-- A row is the claim: the sweeper inserts it (on conflict do nothing) before
-- notifying, so concurrent instances and repeated sweeps send once. The pickup
-- instant is part of the key, so a moved slot re-arms both reminders.
-- skipped = true marks a reminder that was already past when the order was
-- confirmed (claimed so it is never sent late). Written by the backend only
-- (no role permissions); rows go away with their order.
CREATE TABLE IF NOT EXISTS public.order_ready_reminders (
  order_id uuid NOT NULL REFERENCES public.orders (id) ON DELETE CASCADE,
  kind smallint NOT NULL,
  pickup_at timestamptz NOT NULL,
  skipped boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT order_ready_reminders_pkey PRIMARY KEY (order_id, kind, pickup_at),
  CONSTRAINT order_ready_reminders_kind_check CHECK (kind IN (15, 30))
);

COMMENT ON TABLE public.order_ready_reminders IS
  'Mark-ready reminders sent to the business for scheduled orders (idempotency key: order, kind, pickup instant).';
COMMENT ON COLUMN public.order_ready_reminders.kind IS
  'Minutes before the pickup instant: 30 or 15.';
COMMENT ON COLUMN public.order_ready_reminders.skipped IS
  'True when the reminder was claimed but not sent because its time had already passed at confirm.';

-- Delivery overdue (replaces auto-failing in-delivery orders).
--
-- An order that is picked_up / in_transit / out_for_delivery past its window plus
-- grace is no longer flipped to `failed`: the item is with the agent, so the order
-- stays deliverable and is only marked overdue (once), reminded on a bounded
-- schedule, then escalated to ops. A timestamp + a counter on orders are enough;
-- no new order_status value (every status-switch in web, mobile, Lambda and the
-- admin tools would otherwise need a new case).
--
-- delivery_overdue_at           set once by CAS (IS NULL) when the order went overdue.
-- delivery_overdue_notices_sent party notices already sent (0 = none; 1 = first
--                               notice; 2, 3 = daily reminders). CAS-incremented.
-- delivery_overdue_escalated_at set once by CAS when ops got the day-3 escalation;
--                               ends the schedule.
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS delivery_overdue_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS delivery_overdue_notices_sent smallint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS delivery_overdue_escalated_at timestamptz NULL;

ALTER TABLE public.orders
  DROP CONSTRAINT IF EXISTS orders_delivery_overdue_notices_sent_range;
ALTER TABLE public.orders
  ADD CONSTRAINT orders_delivery_overdue_notices_sent_range
  CHECK (delivery_overdue_notices_sent BETWEEN 0 AND 3);

-- Serves the hourly reminder sweep: open overdue deliveries only. Tiny partial
-- index (rows leave it when the order is delivered or escalated). Marking new
-- overdue orders is served by idx_orders_current_status (in-delivery statuses).
CREATE INDEX IF NOT EXISTS idx_orders_delivery_overdue_open
  ON public.orders (delivery_overdue_at)
  WHERE delivery_overdue_at IS NOT NULL
    AND delivery_overdue_escalated_at IS NULL
    AND current_status IN ('picked_up', 'in_transit', 'out_for_delivery');

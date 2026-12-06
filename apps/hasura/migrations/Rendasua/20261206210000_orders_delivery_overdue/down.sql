DROP INDEX IF EXISTS public.idx_orders_delivery_overdue_open;
ALTER TABLE public.orders
  DROP CONSTRAINT IF EXISTS orders_delivery_overdue_notices_sent_range;
ALTER TABLE public.orders
  DROP COLUMN IF EXISTS delivery_overdue_escalated_at,
  DROP COLUMN IF EXISTS delivery_overdue_notices_sent,
  DROP COLUMN IF EXISTS delivery_overdue_at;

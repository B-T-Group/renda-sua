DROP INDEX IF EXISTS public.idx_support_tickets_rental_booking_id;

ALTER TABLE public.support_tickets
  DROP CONSTRAINT IF EXISTS support_tickets_order_or_booking_chk;

-- Restore order-only tickets: drop rental-linked rows first.
DELETE FROM public.support_tickets WHERE order_id IS NULL;

ALTER TABLE public.support_tickets
  DROP COLUMN IF EXISTS rental_booking_id;

ALTER TABLE public.support_tickets
  ALTER COLUMN order_id SET NOT NULL;

COMMENT ON TABLE public.support_tickets IS
  'User support and dispute tickets linked to orders';

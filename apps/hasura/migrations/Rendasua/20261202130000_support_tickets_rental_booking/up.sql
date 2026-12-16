-- Allow support tickets for rental bookings (not only sale orders).
ALTER TABLE public.support_tickets
  ALTER COLUMN order_id DROP NOT NULL;

ALTER TABLE public.support_tickets
  ADD COLUMN IF NOT EXISTS rental_booking_id UUID REFERENCES public.rental_bookings(id) ON DELETE CASCADE;

ALTER TABLE public.support_tickets
  DROP CONSTRAINT IF EXISTS support_tickets_order_or_booking_chk;

ALTER TABLE public.support_tickets
  ADD CONSTRAINT support_tickets_order_or_booking_chk
  CHECK (
    (order_id IS NOT NULL AND rental_booking_id IS NULL)
    OR (order_id IS NULL AND rental_booking_id IS NOT NULL)
  );

CREATE INDEX IF NOT EXISTS idx_support_tickets_rental_booking_id
  ON public.support_tickets(rental_booking_id);

COMMENT ON TABLE public.support_tickets IS
  'User support and dispute tickets linked to an order or a rental booking';

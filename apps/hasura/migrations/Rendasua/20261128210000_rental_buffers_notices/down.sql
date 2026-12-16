DROP TRIGGER IF EXISTS rental_push_back_pickup_deadlines ON public.rental_bookings;
DROP FUNCTION IF EXISTS public.rental_push_back_pickup_deadlines();

DELETE FROM public.message_types WHERE id IN ('RENTAL_PICKUP_CLOSING', 'RENTAL_PAST_GRACE');

ALTER TABLE public.rental_bookings
  DROP COLUMN IF EXISTS grace_ended_notified_at,
  DROP COLUMN IF EXISTS pickup_closing_notified_at;

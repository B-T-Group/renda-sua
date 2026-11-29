DELETE FROM public.message_types WHERE id IN ('RENTAL_PICKUP_CLOSING', 'RENTAL_PAST_GRACE');

ALTER TABLE public.rental_bookings
  DROP COLUMN IF EXISTS grace_ended_notified_at,
  DROP COLUMN IF EXISTS pickup_closing_notified_at;

-- Rental pickup window and return buffer, PR 3: notice stamps and message types.
--
-- * pickup_closing_notified_at: the "pickup window ends soon" notice went out
--   (30 min before pickup_deadline_at).
-- * grace_ended_notified_at: the "return grace ended" notice went out
--   (return due + return_buffer_hours, still unreturned).
-- Both are set by the system cron only. Idempotent.

ALTER TABLE public.rental_bookings
  ADD COLUMN IF NOT EXISTS pickup_closing_notified_at timestamptz,
  ADD COLUMN IF NOT EXISTS grace_ended_notified_at timestamptz;

COMMENT ON COLUMN public.rental_bookings.pickup_closing_notified_at IS
  'When the pickup-window-closing notice was sent (rentals_buffers_enabled).';
COMMENT ON COLUMN public.rental_bookings.grace_ended_notified_at IS
  'When the return-grace-ended notice was sent (rentals_buffers_enabled).';

INSERT INTO public.message_types (id, comment)
VALUES
  ('RENTAL_PICKUP_CLOSING', 'The rental pickup window ends soon; the booking is cancelled if not started by the deadline.'),
  ('RENTAL_PAST_GRACE', 'A started rental passed its return grace period and is not reported returned; hourly late fees apply.')
ON CONFLICT (id) DO NOTHING;

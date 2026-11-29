-- Rental pickup window and return buffer, PR 3: notice stamps and message types.
--
-- * pickup_closing_notified_at: the "pickup window ends soon" notice went out
--   (30 min before pickup_deadline_at).
-- * grace_ended_notified_at: the "return grace ended" notice went out
--   (return due + return_buffer_hours, still unreturned).
-- Both are set by the system cron only. Idempotent.
--
-- * rental_push_back_pickup_deadlines (AFTER UPDATE OF status on rental_bookings):
--   when an earlier rental of the same listing is completed (the unit is back),
--   a confirmed or reserved booking scheduled after that rental's due time whose
--   pickup deadline falls inside [now, now + its pickup window) gets
--   pickup_deadline_at = LEAST(GREATEST(old deadline, listing now + its pickup
--   window), end_at), and its pickup-closing notice may be sent again. A late
--   previous renter therefore never costs the next renter the pickup. While the
--   unit is still out the cron does not cancel (see RentalsService.unitStillOut).
--   On time (inside the return grace) the old deadline already is later, so nothing
--   changes.

ALTER TABLE public.rental_bookings
  ADD COLUMN IF NOT EXISTS pickup_closing_notified_at timestamptz,
  ADD COLUMN IF NOT EXISTS grace_ended_notified_at timestamptz;

COMMENT ON COLUMN public.rental_bookings.pickup_closing_notified_at IS
  'When the pickup-window-closing notice was sent (set by the system cron only).';
COMMENT ON COLUMN public.rental_bookings.grace_ended_notified_at IS
  'When the return-grace-ended notice was sent (set by the system cron only).';

INSERT INTO public.message_types (id, comment)
VALUES
  ('RENTAL_PICKUP_CLOSING', 'The rental pickup window ends soon; the booking is cancelled if not started by the deadline.'),
  ('RENTAL_PAST_GRACE', 'A started rental passed its return grace period and is not reported returned (hourly listings: late fees apply).')
ON CONFLICT (id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.rental_push_back_pickup_deadlines()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_wall timestamptz;
  v_due timestamptz;
BEGIN
  IF NEW.status::text <> 'completed' OR OLD.status::text NOT IN ('active', 'awaiting_return') THEN
    RETURN NEW;
  END IF;
  v_wall := public.rental_wall_now(now(), public.rental_booking_country(NEW.rental_location_listing_id));
  v_due := COALESCE(NEW.return_due_at, NEW.end_at);
  UPDATE public.rental_bookings b
     SET pickup_deadline_at = LEAST(
           GREATEST(b.pickup_deadline_at, v_wall + make_interval(hours => b.pickup_window_hours)),
           b.end_at
         ),
         pickup_closing_notified_at = NULL
   WHERE b.rental_location_listing_id = NEW.rental_location_listing_id
     AND b.id <> NEW.id
     AND b.status::text IN ('confirmed', 'reserved')
     AND b.actual_start_at IS NULL
     AND b.pickup_deadline_at IS NOT NULL
     AND b.pickup_window_hours IS NOT NULL
     AND b.start_at >= v_due
     AND b.start_at <= v_wall
     AND b.end_at > v_wall
     AND b.pickup_deadline_at < v_wall + make_interval(hours => b.pickup_window_hours);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS rental_push_back_pickup_deadlines ON public.rental_bookings;
CREATE TRIGGER rental_push_back_pickup_deadlines
  AFTER UPDATE OF status ON public.rental_bookings
  FOR EACH ROW
  WHEN (NEW.status::text = 'completed' AND OLD.status::text IS DISTINCT FROM 'completed')
  EXECUTE FUNCTION public.rental_push_back_pickup_deadlines();

-- Rental pickup window and return buffer, PR 2: freeze at accept and start rules.
--
-- * rental_booking_freeze_buffers (BEFORE INSERT on rental_bookings): while
--   rentals_buffers_enabled is on for the listing, copies the effective pickup
--   window and return buffer onto the booking and sets pickup_deadline_at. It runs
--   inside reserve_proposed_rental_booking, so the windows inserted next get
--   blocked_end_at from the frozen buffer and the capacity guard sees them.
-- * pickup_deadline_at (D1), listing wall clock like start_at: an hourly first
--   window gives LEAST(start_at + pickup window, end_at); an all-day first window
--   keeps end_at.
-- * rental_mark_started: start is refused once the frozen pickup_deadline_at has
--   passed (rental_pickup_window_closed), and while the unit is still out on an
--   earlier rental (rental_unit_still_in_use). Signature unchanged.
-- Idempotent.

-- Billing of the earliest window in a request, read without casts so a malformed
-- value cannot abort an accept. ISO timestamps in one format sort as text.
CREATE OR REPLACE FUNCTION public.rental_first_window_billing(p_request_id uuid)
RETURNS text
LANGUAGE sql
STABLE
AS $$
  SELECT w->>'billing'
    FROM public.rental_requests r,
         jsonb_array_elements(
           CASE WHEN jsonb_typeof(r.rental_selection_windows) = 'array'
                THEN r.rental_selection_windows ELSE '[]'::jsonb END
         ) w
   WHERE r.id = p_request_id
   ORDER BY w->>'start_at'
   LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.rental_pickup_deadline(
  p_start_at timestamptz,
  p_end_at timestamptz,
  p_hours integer,
  p_first_billing text
) RETURNS timestamptz
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN p_start_at IS NULL OR p_end_at IS NULL OR p_hours IS NULL THEN NULL
    WHEN p_first_billing = 'all_day' THEN p_end_at
    ELSE LEAST(p_start_at + make_interval(hours => p_hours), p_end_at)
  END;
$$;

CREATE OR REPLACE FUNCTION public.rental_booking_freeze_buffers()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.pickup_window_hours IS NOT NULL
     OR NOT public.rental_buffers_enabled(NEW.rental_location_listing_id) THEN
    RETURN NEW;
  END IF;
  NEW.pickup_window_hours := public.rental_effective_pickup_window_hours(NEW.rental_location_listing_id);
  NEW.return_buffer_hours := COALESCE(public.rental_effective_return_buffer_hours(NEW.rental_location_listing_id), 0);
  NEW.pickup_deadline_at := public.rental_pickup_deadline(
    NEW.start_at,
    NEW.end_at,
    NEW.pickup_window_hours,
    public.rental_first_window_billing(NEW.rental_request_id)
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS rental_booking_freeze_buffers ON public.rental_bookings;
CREATE TRIGGER rental_booking_freeze_buffers
  BEFORE INSERT ON public.rental_bookings
  FOR EACH ROW
  EXECUTE FUNCTION public.rental_booking_freeze_buffers();

CREATE OR REPLACE FUNCTION public.rental_mark_started(p_booking_id uuid, p_at timestamptz)
RETURNS SETOF public.rental_bookings
LANGUAGE plpgsql
VOLATILE
AS $$
DECLARE
  v_booking public.rental_bookings%ROWTYPE;
  v_country text;
  v_opens timestamptz;
  v_cap integer;
BEGIN
  SELECT * INTO v_booking
    FROM public.rental_bookings
   WHERE id = p_booking_id
   FOR UPDATE;
  IF NOT FOUND OR v_booking.status::text <> 'confirmed' THEN
    RETURN;
  END IF;
  IF v_booking.inspection_policy_version IS NOT NULL AND NOT (
    v_booking.pickup_ack_current = true
    AND v_booking.pickup_accepted_version_id IS NOT NULL
    AND v_booking.pickup_accepted_version_id IS NOT DISTINCT FROM v_booking.pickup_current_version_id
  ) THEN
    RETURN;
  END IF;

  v_country := public.rental_booking_country(v_booking.rental_location_listing_id);
  v_opens := public.rental_start_opens_at(v_booking.start_at, v_country);
  -- start_at / end_at / pickup_deadline_at are listing wall clock; p_at is a real
  -- instant. Compare on the listing clock. actual_start_at keeps the real p_at.
  IF public.rental_wall_now(p_at, v_country) < v_opens
     OR public.rental_wall_now(p_at, v_country) >= v_booking.end_at THEN
    RAISE EXCEPTION 'rental_start_window'
      USING ERRCODE = 'check_violation', DETAIL = v_opens::text;
  END IF;
  IF v_booking.pickup_deadline_at IS NOT NULL
     AND public.rental_wall_now(p_at, v_country) >= v_booking.pickup_deadline_at THEN
    RAISE EXCEPTION 'rental_pickup_window_closed'
      USING ERRCODE = 'check_violation', DETAIL = v_booking.pickup_deadline_at::text;
  END IF;
  IF public.rental_buffers_enabled(v_booking.rental_location_listing_id) THEN
    SELECT GREATEST(COALESCE(units_available, 1), 1) INTO v_cap
      FROM public.rental_location_listings
     WHERE id = v_booking.rental_location_listing_id
     FOR NO KEY UPDATE;
    IF public.rental_ongoing_units(v_booking.rental_location_listing_id, p_booking_id)
       + GREATEST(COALESCE(v_booking.units_booked, 1), 1) > v_cap THEN
      RAISE EXCEPTION 'rental_unit_still_in_use'
        USING ERRCODE = 'check_violation', DETAIL = 'rental_capacity_exceeded';
    END IF;
  END IF;

  UPDATE public.rental_bookings
     SET status = 'active',
         actual_start_at = p_at,
         return_due_at = public.rental_early_start_return_due(
           v_booking.start_at,
           v_booking.end_at,
           v_booking.rental_pricing_snapshot,
           p_at,
           v_country
         ),
         updated_at = now()
   WHERE id = p_booking_id
     AND status = 'confirmed'
  RETURNING * INTO v_booking;
  IF FOUND THEN
    RETURN NEXT v_booking;
  END IF;
  RETURN;
END;
$$;

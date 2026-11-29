DROP TRIGGER IF EXISTS rental_capacity_guard_window ON public.rental_booking_windows;
DROP TRIGGER IF EXISTS rental_capacity_guard_booking ON public.rental_bookings;
DROP TRIGGER IF EXISTS rental_booking_buffer_sync ON public.rental_bookings;
DROP TRIGGER IF EXISTS rental_window_blocked_end ON public.rental_booking_windows;
DROP FUNCTION IF EXISTS public.rental_capacity_guard_window();
DROP FUNCTION IF EXISTS public.rental_capacity_guard_booking();
DROP FUNCTION IF EXISTS public.rental_assert_booking_capacity(uuid);
DROP FUNCTION IF EXISTS public.rental_scheduled_peak(uuid, timestamptz, timestamptz);
DROP FUNCTION IF EXISTS public.rental_booking_buffer_sync();
DROP FUNCTION IF EXISTS public.rental_window_blocked_end();

CREATE OR REPLACE FUNCTION public.rental_peak_units_held(
  p_listing_id uuid,
  p_start timestamptz,
  p_end timestamptz,
  p_now timestamptz
) RETURNS integer
LANGUAGE sql
STABLE
AS $$
  WITH windows AS (
    SELECT
      GREATEST(w.start_at, p_start) AS s,
      LEAST(w.end_at, p_end) AS e,
      GREATEST(COALESCE(b.units_booked, 1), 1) AS units
    FROM public.rental_booking_windows w
    JOIN public.rental_bookings b ON b.id = w.rental_booking_id
    WHERE b.rental_location_listing_id = p_listing_id
      AND w.start_at < p_end
      AND w.end_at > p_start
      AND (
        b.status::text IN ('reserved', 'confirmed', 'active', 'awaiting_return')
        OR (b.status::text = 'proposed' AND b.contract_expires_at > p_now)
      )
  ),
  events AS (
    SELECT s AS t, units AS delta FROM windows WHERE e > s
    UNION ALL
    SELECT e AS t, -units AS delta FROM windows WHERE e > s
  ),
  ordered AS (
    SELECT SUM(delta) OVER (ORDER BY t, delta) AS running
    FROM events
  )
  SELECT COALESCE(MAX(running), 0)::integer FROM ordered;
$$;

CREATE OR REPLACE FUNCTION public.rental_peak_units_held_except(
  p_listing_id uuid,
  p_start timestamptz,
  p_end timestamptz,
  p_now timestamptz,
  p_exclude_request_id uuid
) RETURNS integer
LANGUAGE sql
STABLE
AS $$
  WITH windows AS (
    SELECT
      GREATEST(w.start_at, p_start) AS s,
      LEAST(w.end_at, p_end) AS e,
      GREATEST(COALESCE(b.units_booked, 1), 1) AS units
    FROM public.rental_booking_windows w
    JOIN public.rental_bookings b ON b.id = w.rental_booking_id
    WHERE b.rental_location_listing_id = p_listing_id
      AND b.rental_request_id IS DISTINCT FROM p_exclude_request_id
      AND w.start_at < p_end
      AND w.end_at > p_start
      AND (
        b.status::text IN ('reserved', 'confirmed', 'active', 'awaiting_return')
        OR (b.status::text = 'proposed' AND b.contract_expires_at > p_now)
      )
  ),
  events AS (
    SELECT s AS t, units AS delta FROM windows WHERE e > s
    UNION ALL
    SELECT e AS t, -units AS delta FROM windows WHERE e > s
  ),
  ordered AS (
    SELECT SUM(delta) OVER (ORDER BY t, delta) AS running
    FROM events
  )
  SELECT COALESCE(MAX(running), 0)::integer FROM ordered;
$$;

DROP FUNCTION IF EXISTS public.rental_peak_units_core(uuid, timestamptz, timestamptz, timestamptz, uuid, uuid);
DROP FUNCTION IF EXISTS public.rental_ongoing_units(uuid, uuid);
DROP FUNCTION IF EXISTS public.rental_effective_pickup_window_hours(uuid);
DROP FUNCTION IF EXISTS public.rental_effective_return_buffer_hours(uuid);
DROP FUNCTION IF EXISTS public.rental_config_hours(text, text, integer, integer);
DROP FUNCTION IF EXISTS public.rental_buffers_enabled(uuid);
DROP FUNCTION IF EXISTS public.rental_config_row(text, text);
DROP FUNCTION IF EXISTS public.rental_country_code(text);

DELETE FROM public.application_configurations
 WHERE config_key IN ('rentals_buffers_enabled', 'rental_pickup_window_hours', 'rental_return_buffer_hours');

DROP INDEX IF EXISTS public.idx_rental_booking_windows_blocked_range;
ALTER TABLE public.rental_booking_windows DROP COLUMN IF EXISTS blocked_end_at;

ALTER TABLE public.rental_bookings
  DROP COLUMN IF EXISTS return_buffer_hours,
  DROP COLUMN IF EXISTS pickup_deadline_at,
  DROP COLUMN IF EXISTS pickup_window_hours;

ALTER TABLE public.rental_location_listings
  DROP COLUMN IF EXISTS return_buffer_hours,
  DROP COLUMN IF EXISTS pickup_window_hours;

ALTER TABLE public.business_locations
  DROP COLUMN IF EXISTS rental_return_buffer_hours,
  DROP COLUMN IF EXISTS rental_pickup_window_hours;

ALTER TABLE public.businesses
  DROP COLUMN IF EXISTS rental_return_buffer_hours,
  DROP COLUMN IF EXISTS rental_pickup_window_hours;

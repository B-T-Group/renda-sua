-- Rental pickup window, return buffer and availability (REN-21, plan docs/rentals/buffers-availability-plan.md).
--
-- * Pickup window: hours after start_at the renter has to start the rental.
-- * Return buffer: hours after the due time the renter can return with no late fee.
--   The same hours block the calendar after each booking.
-- * Precedence: listing > location > business > country config > global config > 2.
--   Bookings freeze the resolved values when the business accepts.
-- * Ongoing rentals (active, awaiting_return) hold their units on every date
--   until the return is confirmed.
-- Everything is behind rentals_buffers_enabled (seeded false). With the flag off
-- the capacity functions keep their previous results and the guard trigger is a no-op.
-- Idempotent.

ALTER TABLE public.businesses
  ADD COLUMN IF NOT EXISTS rental_pickup_window_hours integer,
  ADD COLUMN IF NOT EXISTS rental_return_buffer_hours integer;

ALTER TABLE public.business_locations
  ADD COLUMN IF NOT EXISTS rental_pickup_window_hours integer,
  ADD COLUMN IF NOT EXISTS rental_return_buffer_hours integer;

ALTER TABLE public.rental_location_listings
  ADD COLUMN IF NOT EXISTS pickup_window_hours integer,
  ADD COLUMN IF NOT EXISTS return_buffer_hours integer;

ALTER TABLE public.rental_bookings
  ADD COLUMN IF NOT EXISTS pickup_window_hours integer,
  ADD COLUMN IF NOT EXISTS pickup_deadline_at timestamptz,
  ADD COLUMN IF NOT EXISTS return_buffer_hours integer NOT NULL DEFAULT 0;

DO $$
DECLARE
  v_table text;
  v_pickup text;
  v_return text;
BEGIN
  FOR v_table, v_pickup, v_return IN
    SELECT * FROM (VALUES
      ('businesses', 'rental_pickup_window_hours', 'rental_return_buffer_hours'),
      ('business_locations', 'rental_pickup_window_hours', 'rental_return_buffer_hours'),
      ('rental_location_listings', 'pickup_window_hours', 'return_buffer_hours'),
      ('rental_bookings', 'pickup_window_hours', 'return_buffer_hours')
    ) AS t(tbl, pickup, ret)
  LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = v_table || '_pickup_window_hours_range') THEN
      EXECUTE format(
        'ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (%I IS NULL OR %I BETWEEN 1 AND 24)',
        v_table, v_table || '_pickup_window_hours_range', v_pickup, v_pickup
      );
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = v_table || '_return_buffer_hours_range') THEN
      EXECUTE format(
        'ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (%I IS NULL OR %I BETWEEN 0 AND 24)',
        v_table, v_table || '_return_buffer_hours_range', v_return, v_return
      );
    END IF;
  END LOOP;
END;
$$;

COMMENT ON COLUMN public.businesses.rental_pickup_window_hours IS
  'Business default: hours after a rental start the renter has to pick up (1-24). NULL = platform default.';
COMMENT ON COLUMN public.businesses.rental_return_buffer_hours IS
  'Business default: hours after the return due time with no late fee, also blocked on the calendar (0-24). NULL = platform default.';
COMMENT ON COLUMN public.business_locations.rental_pickup_window_hours IS
  'Location override of the business pickup window. NULL = business default.';
COMMENT ON COLUMN public.business_locations.rental_return_buffer_hours IS
  'Location override of the business return buffer. NULL = business default.';
COMMENT ON COLUMN public.rental_location_listings.pickup_window_hours IS
  'Listing override of the pickup window. NULL = location, then business, then platform default.';
COMMENT ON COLUMN public.rental_location_listings.return_buffer_hours IS
  'Listing override of the return buffer. NULL = location, then business, then platform default.';
COMMENT ON COLUMN public.rental_bookings.pickup_window_hours IS
  'Pickup window frozen when the business accepted. NULL = booking accepted before rentals_buffers_enabled (legacy start rules).';
COMMENT ON COLUMN public.rental_bookings.pickup_deadline_at IS
  'Last moment to start the rental, frozen at accept. Listing wall clock written as UTC components, like start_at. NULL = legacy rules.';
COMMENT ON COLUMN public.rental_bookings.return_buffer_hours IS
  'Return buffer frozen at accept: hours after the due time with no late fee, also blocked on the calendar. 0 = no buffer (legacy).';

ALTER TABLE public.rental_booking_windows
  ADD COLUMN IF NOT EXISTS blocked_end_at timestamptz;

UPDATE public.rental_booking_windows w
   SET blocked_end_at = w.end_at + make_interval(hours => COALESCE(b.return_buffer_hours, 0))
  FROM public.rental_bookings b
 WHERE b.id = w.rental_booking_id
   AND w.blocked_end_at IS NULL;

ALTER TABLE public.rental_booking_windows
  ALTER COLUMN blocked_end_at SET NOT NULL;

COMMENT ON COLUMN public.rental_booking_windows.blocked_end_at IS
  'end_at plus the booking return buffer. Capacity checks block [start_at, blocked_end_at). Kept in sync by triggers.';

CREATE INDEX IF NOT EXISTS idx_rental_booking_windows_blocked_range
  ON public.rental_booking_windows (start_at, blocked_end_at);

INSERT INTO public.application_configurations (
  config_key, config_name, description, data_type, boolean_value,
  country_code, status, version, tags
)
SELECT
  'rentals_buffers_enabled',
  'Rental pickup window and return buffer',
  'Pickup window after the start, return buffer after the due time, and ongoing rentals holding their units. Country row first, then global row, default false.',
  'boolean', false, NULL, 'active', 1,
  ARRAY['rentals', 'feature-flag']
WHERE NOT EXISTS (
  SELECT 1 FROM public.application_configurations
  WHERE config_key = 'rentals_buffers_enabled' AND country_code IS NULL
);

INSERT INTO public.application_configurations (
  config_key, config_name, description, data_type, number_value, min_value, max_value,
  country_code, status, version, tags
)
SELECT v.config_key, v.config_name, v.description, 'number', 2, v.min_value, 24, NULL, 'active', 1,
       ARRAY['rentals']
  FROM (VALUES
    ('rental_pickup_window_hours', 'Rental pickup window (hours)',
     'Platform default hours after a rental start the renter has to pick up. Country row wins. Default 2.', 1),
    ('rental_return_buffer_hours', 'Rental return buffer (hours)',
     'Platform default hours after the return due time with no late fee, also blocked on the calendar. Country row wins. Default 2.', 0)
  ) AS v(config_key, config_name, description, min_value)
 WHERE NOT EXISTS (
   SELECT 1 FROM public.application_configurations c
    WHERE c.config_key = v.config_key AND c.country_code IS NULL
 );

-- ISO 3166 alpha-2 for the address country values rentals use (codes or names).
CREATE OR REPLACE FUNCTION public.rental_country_code(p_country text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE public.normalized_country_key(p_country)
    WHEN 'CAMEROON' THEN 'CM'
    WHEN 'CAMEROUN' THEN 'CM'
    WHEN 'CANADA' THEN 'CA'
    WHEN 'GABON' THEN 'GA'
    WHEN 'TOGO' THEN 'TG'
    WHEN 'BENIN' THEN 'BJ'
    WHEN 'BÉNIN' THEN 'BJ'
    WHEN 'COTE D''IVOIRE' THEN 'CI'
    WHEN 'CÔTE D''IVOIRE' THEN 'CI'
    WHEN 'IVORY COAST' THEN 'CI'
    WHEN 'CONGO' THEN 'CG'
    WHEN 'PHILIPPINES' THEN 'PH'
    WHEN 'USA' THEN 'US'
    WHEN 'UNITED STATES' THEN 'US'
    ELSE CASE
      WHEN length(public.normalized_country_key(p_country)) = 2 THEN public.normalized_country_key(p_country)
      ELSE NULL
    END
  END;
$$;

-- Active config row for a key: the country row wins over the global row.
CREATE OR REPLACE FUNCTION public.rental_config_row(p_key text, p_country text)
RETURNS public.application_configurations
LANGUAGE sql
STABLE
AS $$
  SELECT c.*
    FROM public.application_configurations c
   WHERE c.config_key = p_key
     AND c.status = 'active'
     AND (c.country_code IS NULL OR c.country_code = public.rental_country_code(p_country))
   ORDER BY (c.country_code IS NULL), c.version DESC
   LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.rental_buffers_enabled(p_listing_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE(
    (public.rental_config_row('rentals_buffers_enabled', public.rental_booking_country(p_listing_id))).boolean_value,
    false
  );
$$;

-- Whole hours in [p_min, 24] from a config row, else the fallback.
CREATE OR REPLACE FUNCTION public.rental_config_hours(p_key text, p_country text, p_min integer, p_fallback integer)
RETURNS integer
LANGUAGE sql
STABLE
AS $$
  SELECT CASE
    WHEN v IS NOT NULL AND v = trunc(v) AND v BETWEEN p_min AND 24 THEN v::integer
    ELSE p_fallback
  END
  FROM (SELECT (public.rental_config_row(p_key, p_country)).number_value AS v) r;
$$;

-- listing > location > business > country > global > 2.
CREATE OR REPLACE FUNCTION public.rental_effective_return_buffer_hours(p_listing_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE(
    l.return_buffer_hours,
    bl.rental_return_buffer_hours,
    biz.rental_return_buffer_hours,
    public.rental_config_hours('rental_return_buffer_hours', a.country, 0, 2)
  )
    FROM public.rental_location_listings l
    JOIN public.rental_items i ON i.id = l.rental_item_id
    JOIN public.businesses biz ON biz.id = i.business_id
    JOIN public.business_locations bl ON bl.id = l.business_location_id
    LEFT JOIN public.addresses a ON a.id = bl.address_id
   WHERE l.id = p_listing_id;
$$;

CREATE OR REPLACE FUNCTION public.rental_effective_pickup_window_hours(p_listing_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE(
    l.pickup_window_hours,
    bl.rental_pickup_window_hours,
    biz.rental_pickup_window_hours,
    public.rental_config_hours('rental_pickup_window_hours', a.country, 1, 2)
  )
    FROM public.rental_location_listings l
    JOIN public.rental_items i ON i.id = l.rental_item_id
    JOIN public.businesses biz ON biz.id = i.business_id
    JOIN public.business_locations bl ON bl.id = l.business_location_id
    LEFT JOIN public.addresses a ON a.id = bl.address_id
   WHERE l.id = p_listing_id;
$$;

-- Units out on a started rental whose return is not confirmed yet.
CREATE OR REPLACE FUNCTION public.rental_ongoing_units(p_listing_id uuid, p_exclude_booking_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE(SUM(GREATEST(COALESCE(b.units_booked, 1), 1)), 0)::integer
    FROM public.rental_bookings b
   WHERE b.rental_location_listing_id = p_listing_id
     AND b.status::text IN ('active', 'awaiting_return')
     AND b.id IS DISTINCT FROM p_exclude_booking_id;
$$;

-- Peak held units over [p_start, p_end). Flag off: the previous rule (all held
-- statuses, [start_at, end_at)). Flag on: ongoing units on every date, plus the
-- scheduled holds over [start_at, blocked_end_at), with the candidate extended by
-- the listing's return buffer.
CREATE OR REPLACE FUNCTION public.rental_peak_units_core(
  p_listing_id uuid,
  p_start timestamptz,
  p_end timestamptz,
  p_now timestamptz,
  p_exclude_request_id uuid,
  p_exclude_booking_id uuid
) RETURNS integer
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  v_on boolean := public.rental_buffers_enabled(p_listing_id);
  v_end timestamptz := p_end;
  v_ongoing integer := 0;
  v_peak integer;
BEGIN
  IF v_on THEN
    v_end := p_end + make_interval(hours => COALESCE(public.rental_effective_return_buffer_hours(p_listing_id), 0));
    v_ongoing := public.rental_ongoing_units(p_listing_id, p_exclude_booking_id);
  END IF;
  WITH windows AS (
    SELECT
      GREATEST(w.start_at, p_start) AS s,
      LEAST(CASE WHEN v_on THEN w.blocked_end_at ELSE w.end_at END, v_end) AS e,
      GREATEST(COALESCE(b.units_booked, 1), 1) AS units
    FROM public.rental_booking_windows w
    JOIN public.rental_bookings b ON b.id = w.rental_booking_id
    WHERE b.rental_location_listing_id = p_listing_id
      AND (p_exclude_request_id IS NULL OR b.rental_request_id IS DISTINCT FROM p_exclude_request_id)
      AND (p_exclude_booking_id IS NULL OR b.id <> p_exclude_booking_id)
      AND w.start_at < v_end
      AND (CASE WHEN v_on THEN w.blocked_end_at ELSE w.end_at END) > p_start
      AND (
        (b.status::text IN ('reserved', 'confirmed'))
        OR (NOT v_on AND b.status::text IN ('active', 'awaiting_return'))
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
  SELECT COALESCE(MAX(running), 0)::integer INTO v_peak FROM ordered;
  RETURN v_ongoing + v_peak;
END;
$$;

CREATE OR REPLACE FUNCTION public.rental_peak_units_held(
  p_listing_id uuid,
  p_start timestamptz,
  p_end timestamptz,
  p_now timestamptz
) RETURNS integer
LANGUAGE sql
STABLE
AS $$
  SELECT public.rental_peak_units_core(p_listing_id, p_start, p_end, p_now, NULL, NULL);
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
  SELECT public.rental_peak_units_core(p_listing_id, p_start, p_end, p_now, p_exclude_request_id, NULL);
$$;

CREATE OR REPLACE FUNCTION public.rental_window_blocked_end()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_hours integer;
BEGIN
  SELECT COALESCE(return_buffer_hours, 0) INTO v_hours
    FROM public.rental_bookings WHERE id = NEW.rental_booking_id;
  NEW.blocked_end_at := NEW.end_at + make_interval(hours => COALESCE(v_hours, 0));
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS rental_window_blocked_end ON public.rental_booking_windows;
CREATE TRIGGER rental_window_blocked_end
  BEFORE INSERT OR UPDATE OF start_at, end_at, rental_booking_id, blocked_end_at ON public.rental_booking_windows
  FOR EACH ROW
  EXECUTE FUNCTION public.rental_window_blocked_end();

CREATE OR REPLACE FUNCTION public.rental_booking_buffer_sync()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  UPDATE public.rental_booking_windows
     SET blocked_end_at = end_at + make_interval(hours => COALESCE(NEW.return_buffer_hours, 0))
   WHERE rental_booking_id = NEW.id;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS rental_booking_buffer_sync ON public.rental_bookings;
CREATE TRIGGER rental_booking_buffer_sync
  AFTER UPDATE OF return_buffer_hours ON public.rental_bookings
  FOR EACH ROW
  WHEN (OLD.return_buffer_hours IS DISTINCT FROM NEW.return_buffer_hours)
  EXECUTE FUNCTION public.rental_booking_buffer_sync();

-- Capacity guard for a booking that takes new units. Locks the listing row so
-- concurrent writers for the same listing run one at a time, then checks every
-- window of the booking: ongoing units + peak scheduled units (this booking
-- included) must fit units_available. No-op while the flag is off.
CREATE OR REPLACE FUNCTION public.rental_assert_booking_capacity(p_booking_id uuid)
RETURNS void
LANGUAGE plpgsql
VOLATILE
AS $$
DECLARE
  v_booking public.rental_bookings%ROWTYPE;
  v_cap integer;
  v_ongoing integer;
  v_window record;
  v_peak integer;
BEGIN
  SELECT * INTO v_booking FROM public.rental_bookings WHERE id = p_booking_id;
  IF NOT FOUND
     OR v_booking.status::text IN ('active', 'awaiting_return')
     OR NOT public.rental_status_holds_units(v_booking.status::text, v_booking.contract_expires_at, now())
     OR NOT public.rental_buffers_enabled(v_booking.rental_location_listing_id) THEN
    RETURN;
  END IF;
  SELECT GREATEST(COALESCE(units_available, 1), 1) INTO v_cap
    FROM public.rental_location_listings
   WHERE id = v_booking.rental_location_listing_id
   FOR NO KEY UPDATE;
  v_ongoing := public.rental_ongoing_units(v_booking.rental_location_listing_id, p_booking_id);
  FOR v_window IN
    SELECT start_at, blocked_end_at FROM public.rental_booking_windows WHERE rental_booking_id = p_booking_id
  LOOP
    v_peak := public.rental_scheduled_peak(v_booking.rental_location_listing_id, v_window.start_at, v_window.blocked_end_at);
    IF v_ongoing + v_peak > v_cap THEN
      RAISE EXCEPTION 'rental_request_unavailable'
        USING ERRCODE = 'check_violation', DETAIL = 'rental_capacity_exceeded';
    END IF;
  END LOOP;
END;
$$;

-- Peak scheduled units over [p_start, p_end) on blocked windows, every scheduled booking included.
CREATE OR REPLACE FUNCTION public.rental_scheduled_peak(
  p_listing_id uuid,
  p_start timestamptz,
  p_end timestamptz
) RETURNS integer
LANGUAGE sql
VOLATILE
AS $$
  WITH windows AS (
    SELECT
      GREATEST(w.start_at, p_start) AS s,
      LEAST(w.blocked_end_at, p_end) AS e,
      GREATEST(COALESCE(b.units_booked, 1), 1) AS units
    FROM public.rental_booking_windows w
    JOIN public.rental_bookings b ON b.id = w.rental_booking_id
    WHERE b.rental_location_listing_id = p_listing_id
      AND w.start_at < p_end
      AND w.blocked_end_at > p_start
      AND (
        b.status::text IN ('reserved', 'confirmed')
        OR (b.status::text = 'proposed' AND b.contract_expires_at > now())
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

CREATE OR REPLACE FUNCTION public.rental_capacity_guard_booking()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF public.rental_status_holds_units(NEW.status::text, NEW.contract_expires_at, now())
     AND (
       NOT public.rental_status_holds_units(OLD.status::text, OLD.contract_expires_at, now())
       OR COALESCE(NEW.units_booked, 1) > COALESCE(OLD.units_booked, 1)
       OR NEW.return_buffer_hours > OLD.return_buffer_hours
     )
  THEN
    PERFORM public.rental_assert_booking_capacity(NEW.id);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS rental_capacity_guard_booking ON public.rental_bookings;
CREATE TRIGGER rental_capacity_guard_booking
  AFTER UPDATE OF status, units_booked, return_buffer_hours ON public.rental_bookings
  FOR EACH ROW
  EXECUTE FUNCTION public.rental_capacity_guard_booking();

CREATE OR REPLACE FUNCTION public.rental_capacity_guard_window()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'UPDATE'
     AND NEW.start_at >= OLD.start_at
     AND NEW.blocked_end_at <= OLD.blocked_end_at
     AND NEW.rental_booking_id = OLD.rental_booking_id THEN
    RETURN NEW;
  END IF;
  PERFORM public.rental_assert_booking_capacity(NEW.rental_booking_id);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS rental_capacity_guard_window ON public.rental_booking_windows;
CREATE TRIGGER rental_capacity_guard_window
  AFTER INSERT OR UPDATE OF start_at, end_at, blocked_end_at, rental_booking_id ON public.rental_booking_windows
  FOR EACH ROW
  EXECUTE FUNCTION public.rental_capacity_guard_window();

DROP FUNCTION IF EXISTS public.reserve_proposed_rental_booking(
  uuid, uuid, uuid, uuid, timestamptz, timestamptz, numeric, text, jsonb,
  text, timestamptz, integer, numeric, jsonb, timestamptz, integer,
  boolean, numeric, uuid
);

CREATE OR REPLACE FUNCTION public.reserve_proposed_rental_booking(
  p_listing_id uuid,
  p_request_id uuid,
  p_client_id uuid,
  p_business_id uuid,
  p_start timestamptz,
  p_end timestamptz,
  p_total numeric,
  p_currency text,
  p_snapshot jsonb,
  p_booking_number text,
  p_contract_expires_at timestamptz,
  p_units integer,
  p_deposit numeric,
  p_windows jsonb,
  p_now timestamptz,
  p_policy_version integer
) RETURNS SETOF public.rental_bookings
LANGUAGE plpgsql
VOLATILE
AS $$
DECLARE
  v_item uuid;
  v_cap integer;
  v_elem jsonb;
  v_peak integer;
  v_row public.rental_bookings%ROWTYPE;
BEGIN
  PERFORM 1 FROM public.rental_location_listings WHERE id = p_listing_id FOR NO KEY UPDATE;
  SELECT rental_item_id, GREATEST(COALESCE(units_available, 1), 1)
    INTO v_item, v_cap
    FROM public.rental_location_listings
   WHERE id = p_listing_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'rental_request_unavailable' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM 1 FROM public.rental_items WHERE id = v_item FOR UPDATE;

  IF COALESCE(jsonb_array_length(p_windows), 0) < 1 OR p_units < 1 THEN
    RAISE EXCEPTION 'rental_request_unavailable' USING ERRCODE = 'check_violation';
  END IF;
  FOR v_elem IN SELECT value FROM jsonb_array_elements(p_windows)
  LOOP
    v_peak := public.rental_peak_units_held(
      p_listing_id,
      (v_elem->>'start_at')::timestamptz,
      (v_elem->>'end_at')::timestamptz,
      p_now
    );
    IF COALESCE(v_peak, 0) + p_units > v_cap THEN
      RAISE EXCEPTION 'rental_request_unavailable' USING ERRCODE = 'check_violation';
    END IF;
  END LOOP;

  INSERT INTO public.rental_bookings (
    rental_request_id, client_id, business_id, rental_location_listing_id,
    start_at, end_at, total_amount, currency, rental_pricing_snapshot,
    status, contract_expires_at, booking_number, units_booked,
    security_deposit_amount, inspection_policy_version
  ) VALUES (
    p_request_id, p_client_id, p_business_id, p_listing_id,
    p_start, p_end, p_total, p_currency::public.currency_enum, p_snapshot,
    'proposed', p_contract_expires_at, p_booking_number, p_units,
    GREATEST(COALESCE(p_deposit, 0), 0), p_policy_version
  )
  RETURNING * INTO v_row;

  INSERT INTO public.rental_booking_windows (rental_booking_id, start_at, end_at)
  SELECT v_row.id, (elem->>'start_at')::timestamptz, (elem->>'end_at')::timestamptz
    FROM jsonb_array_elements(p_windows) elem;

  RETURN NEXT v_row;
END;
$$;

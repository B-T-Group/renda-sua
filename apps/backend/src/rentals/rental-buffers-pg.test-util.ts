/** Minimal tables and helpers the rental buffer migrations read, for disposable pg specs. */
export const BUFFERS_BASE_SCHEMA = `
CREATE TABLE public.addresses (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), country text);
CREATE TABLE public.businesses (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE public.business_locations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id),
  address_id uuid REFERENCES public.addresses(id)
);
CREATE TABLE public.rental_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id)
);
CREATE TABLE public.rental_location_listings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rental_item_id uuid NOT NULL REFERENCES public.rental_items(id),
  business_location_id uuid NOT NULL REFERENCES public.business_locations(id),
  units_available integer NOT NULL DEFAULT 1
);
CREATE TABLE public.rental_bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rental_request_id uuid,
  rental_location_listing_id uuid NOT NULL REFERENCES public.rental_location_listings(id),
  status text NOT NULL,
  units_booked integer NOT NULL DEFAULT 1,
  contract_expires_at timestamptz
);
CREATE TABLE public.rental_booking_windows (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rental_booking_id uuid NOT NULL REFERENCES public.rental_bookings(id),
  start_at timestamptz NOT NULL,
  end_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.application_configurations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  config_key text NOT NULL,
  config_name text,
  description text,
  data_type text,
  boolean_value boolean,
  number_value numeric,
  min_value numeric,
  max_value numeric,
  country_code varchar(2),
  status text,
  version integer,
  tags text[]
);
CREATE FUNCTION public.rental_status_holds_units(p_status text, p_expires timestamptz, p_now timestamptz)
RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT p_status IN ('reserved', 'confirmed', 'active', 'awaiting_return')
    OR (p_status = 'proposed' AND p_expires IS NOT NULL AND p_expires > p_now);
$$;
CREATE FUNCTION public.rental_booking_country(p_listing_id uuid)
RETURNS text LANGUAGE sql STABLE AS $$
  SELECT a.country
    FROM public.rental_location_listings l
    JOIN public.business_locations bl ON bl.id = l.business_location_id
    JOIN public.addresses a ON a.id = bl.address_id
   WHERE l.id = p_listing_id;
$$;
`;

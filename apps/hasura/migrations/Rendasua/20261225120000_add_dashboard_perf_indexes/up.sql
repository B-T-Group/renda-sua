CREATE INDEX IF NOT EXISTS idx_rental_bookings_business_start_at
  ON public.rental_bookings (business_id, start_at);

CREATE INDEX IF NOT EXISTS idx_rental_bookings_business_end_at
  ON public.rental_bookings (business_id, end_at);

CREATE INDEX IF NOT EXISTS idx_items_business_moderation_active
  ON public.items (business_id, moderation_status)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_rental_location_listings_loc_mod_active
  ON public.rental_location_listings (business_location_id, moderation_status)
  WHERE deleted_at IS NULL;

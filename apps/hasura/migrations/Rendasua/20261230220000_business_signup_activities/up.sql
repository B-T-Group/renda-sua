-- Business activities chosen before signup (pre-signup "What do you offer?" step).
-- Multi-select of: store, restaurant, rentals. NULL = not chosen (older signups,
-- email/phone signup that did not send it, or non-business accounts).
-- main_interest keeps sell_items / rent_items / both; this column additionally
-- records whether "restaurant" was picked alone or mixed with other activities,
-- so business setup can keep the restaurant confirmation for mixed selections.
ALTER TABLE public.businesses
  ADD COLUMN IF NOT EXISTS signup_activities text[] NULL;

ALTER TABLE public.businesses
  DROP CONSTRAINT IF EXISTS businesses_signup_activities_chk;
ALTER TABLE public.businesses
  ADD CONSTRAINT businesses_signup_activities_chk CHECK (
    signup_activities IS NULL
    OR (
      cardinality(signup_activities) BETWEEN 1 AND 3
      AND signup_activities <@ ARRAY['store', 'restaurant', 'rentals']::text[]
    )
  );

COMMENT ON COLUMN public.businesses.signup_activities IS
  'Activities picked in the pre-signup business step: any of store, restaurant, rentals. Used by business setup to prefill the restaurant question (restaurant only) or keep the confirmation (restaurant mixed with other activities).';

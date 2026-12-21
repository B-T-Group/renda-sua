-- Card rentals stay closed until capture, hold release, and payout are proven.
-- Missing row stays off. Existing bookings keep their stamped terms.

INSERT INTO public.application_configurations (
  config_key, config_name, description, data_type, boolean_value,
  country_code, status, version, tags
)
SELECT
  'rentals_stripe_v1_enabled',
  'Rentals Stripe v1',
  'Allows new Stripe rental requests after capture, hold release, and Connect payout are proven. Seeded false. Country row wins. Code fallback is false when the row is missing.',
  'boolean', false, NULL, 'active', 1,
  ARRAY['rentals', 'feature-flag']
WHERE NOT EXISTS (
  SELECT 1 FROM public.application_configurations
  WHERE config_key = 'rentals_stripe_v1_enabled' AND country_code IS NULL
);

-- Open new Stripe rental requests globally for the v1 pilot.
-- Country rows still win when present. Existing bookings keep stamped terms.

UPDATE public.application_configurations
SET boolean_value = true,
    description = 'Allows new Stripe rental requests for the listing country. Global row on for the v1 pilot. Country row wins. Missing row stays off.',
    updated_at = NOW()
WHERE config_key = 'rentals_stripe_v1_enabled'
  AND country_code IS NULL
  AND status = 'active';

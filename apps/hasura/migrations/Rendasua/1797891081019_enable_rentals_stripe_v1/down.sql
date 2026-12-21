UPDATE public.application_configurations
SET boolean_value = false,
    description = 'Allows new Stripe rental requests after capture, hold release, and Connect payout are proven. Seeded false. Country row wins. Code fallback is false when the row is missing.',
    updated_at = NOW()
WHERE config_key = 'rentals_stripe_v1_enabled'
  AND country_code IS NULL;

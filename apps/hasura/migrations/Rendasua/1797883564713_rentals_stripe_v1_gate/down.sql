DELETE FROM public.application_configurations
WHERE config_key = 'rentals_stripe_v1_enabled'
  AND country_code IS NULL;

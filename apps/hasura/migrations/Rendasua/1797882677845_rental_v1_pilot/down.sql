DROP INDEX IF EXISTS public.mobile_payment_transactions_rental_entity_status_idx;

DELETE FROM public.application_configurations
WHERE config_key = 'rentals_v1_pilot_enabled'
  AND country_code IS NULL;

ALTER TABLE public.rental_items
  DROP COLUMN IF EXISTS take_home_acknowledged;

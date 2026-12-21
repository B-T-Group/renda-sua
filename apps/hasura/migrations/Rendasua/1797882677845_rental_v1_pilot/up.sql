-- Rentals v1 pilot: take-home acknowledgement and the pilot gate.
-- The flag inserts true so new listings and bookings follow the pilot rules
-- after this migration. Application code treats a missing row as off.

ALTER TABLE public.rental_items
  ADD COLUMN IF NOT EXISTS take_home_acknowledged boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.rental_items.take_home_acknowledged IS
  'Merchant confirmed the take-home listing disclaimer before publishing.';

INSERT INTO public.application_configurations (
  config_key, config_name, description, data_type, boolean_value,
  country_code, status, version, tags
)
SELECT
  'rentals_v1_pilot_enabled',
  'Rentals v1 pilot',
  'Limits new rental requests and listings to one unit, one continuous period, no reservation fee, no security deposit, and no new inspection. Stripe bookings authorize at pickup. Existing bookings keep their stamped policy. Country row wins. Code fallback is false when the row is missing.',
  'boolean', true, NULL, 'active', 1,
  ARRAY['rentals', 'feature-flag']
WHERE NOT EXISTS (
  SELECT 1 FROM public.application_configurations
  WHERE config_key = 'rentals_v1_pilot_enabled' AND country_code IS NULL
);

CREATE INDEX IF NOT EXISTS mobile_payment_transactions_rental_entity_status_idx
  ON public.mobile_payment_transactions (payment_entity, entity_id, status, created_at);

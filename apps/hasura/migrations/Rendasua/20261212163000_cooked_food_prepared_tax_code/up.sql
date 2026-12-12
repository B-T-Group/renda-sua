-- Cooked-food items use the Stripe Tax code for prepared / heated food
-- ("Food for Immediate Consumption", txcd_40060003) instead of the general
-- tangible-goods default (txcd_99999999).

-- items.stripe_tax_code_id has an FK to stripe_tax_codes(id); make sure the
-- prepared-food code exists even if the Stripe code sync has not run.
INSERT INTO public.stripe_tax_codes (id, name, description, group_name, is_active)
VALUES (
    'txcd_40060003',
    'Food for Immediate Consumption',
    'Food and beverage products for immediate consumption (prepared food, heated food, hot beverages).',
    'Food & Beverages',
    TRUE
)
ON CONFLICT (id) DO NOTHING;

-- Only cooked items still on the default (or with no code) are changed; a
-- non-default code chosen by the seller is kept.
UPDATE public.items
SET stripe_tax_code_id = 'txcd_40060003',
    updated_at = NOW()
WHERE is_cooked_food = true
  AND (stripe_tax_code_id IS NULL OR stripe_tax_code_id = 'txcd_99999999');

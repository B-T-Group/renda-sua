-- Revert cooked-food items that carry the prepared-food code back to the
-- general default. The stripe_tax_codes row is kept: it may come from the
-- Stripe sync and may still be referenced.
UPDATE public.items
SET stripe_tax_code_id = 'txcd_99999999',
    updated_at = NOW()
WHERE is_cooked_food = true
  AND stripe_tax_code_id = 'txcd_40060003';

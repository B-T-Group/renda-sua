-- Referrals pay only 10% of Rendasua's net profit (item commission).
-- Historical accruals, statements, premiums, holds and wallet transactions are kept.
-- Holdback settings (hold_percent, hold_days) are unchanged.

UPDATE public.application_configurations
SET boolean_value = false,
    updated_at = NOW()
WHERE config_key = 'business_referral_payout_enabled'
  AND boolean_value IS DISTINCT FROM false;

UPDATE public.application_configurations
SET number_value = 0,
    updated_at = NOW()
WHERE config_key IN (
    'business_referral_payout_amount',
    'business_referral_payout_amount_internal',
    'business_to_business_referral_amount',
    'onboarding_x_first_sale_amount',
    'onboarding_x_self_sale_amount',
    'onboarding_10_first_sale_amount'
  )
  AND number_value IS DISTINCT FROM 0;

-- Include expired grids: an unclosed month can still load the grid that was
-- effective at the start of that month.
UPDATE public.representative_commission_grids
SET base_percent = 10,
    cap_percent = 10,
    activation_amount = 0,
    fast_start_amount = 0,
    quarterly_amount = 0,
    courier_amount = 0,
    ambassador_amount = 0
WHERE base_percent IS DISTINCT FROM 10
   OR cap_percent IS DISTINCT FROM 10
   OR activation_amount IS DISTINCT FROM 0
   OR fast_start_amount IS DISTINCT FROM 0
   OR quarterly_amount IS DISTINCT FROM 0
   OR courier_amount IS DISTINCT FROM 0
   OR ambassador_amount IS DISTINCT FROM 0;

DELETE FROM public.representative_commission_grid_tiers;

-- Referring agents earn 10% of Rendasua's item commission in every market.
-- New markets use a flat 10%: no currency-specific growth thresholds or fixed
-- bonuses are assumed. The existing XAF grid and any existing grids are kept.
-- Currencies without a row use the same default grid in the backend.
INSERT INTO public.representative_commission_grids (
  id, currency, effective_from,
  base_percent, cap_percent, hold_percent, hold_days,
  registration_target, objective_threshold_percent,
  activation_amount, activation_min_sales, activation_window_days,
  fast_start_amount, fast_start_min_registrations, fast_start_window_days,
  fast_start_weekly_sales,
  quarterly_amount, quarterly_min_weeks, quarterly_week_span,
  quarterly_min_registrations_per_week, quarterly_min_weekly_sales,
  courier_amount, courier_min_deliveries, courier_window_days, courier_max_per_month,
  ambassador_amount, ambassador_min_registrations, ambassador_window_days,
  inactive_days
)
SELECT
  market.id::uuid, market.currency::public.currency_enum, now(),
  10, 13, 10, 90,
  40, 70,
  0, 0, 60,
  0, 120, 90,
  0,
  0, 10, 13,
  10, 0,
  0, 25, 45, 20,
  0, 20, 60,
  90
FROM (
  VALUES
    ('7d3c1a10-2026-4122-8000-000000000001', 'CAD'),
    ('7d3c1a10-2026-4122-8000-000000000002', 'CDF'),
    ('7d3c1a10-2026-4122-8000-000000000003', 'XOF')
) AS market(id, currency)
WHERE NOT EXISTS (
  SELECT 1
  FROM public.representative_commission_grids existing
  WHERE existing.currency = market.currency::public.currency_enum
    AND (existing.effective_to IS NULL OR existing.effective_to > now())
)
ON CONFLICT DO NOTHING;

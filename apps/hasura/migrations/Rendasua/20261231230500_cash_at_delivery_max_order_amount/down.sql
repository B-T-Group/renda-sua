-- Rollback Cash at Delivery max order amount config seeds.
DELETE FROM public.application_configurations
WHERE config_key IN (
  'cash_at_delivery_max_order_amount_xaf',
  'cash_at_delivery_max_order_amount_xof',
  'cash_at_delivery_max_order_amount_cad',
  'cash_at_delivery_max_order_amount_usd',
  'cash_at_delivery_max_order_amount_eur',
  'cash_at_delivery_max_order_amount_cdf',
  'cash_at_delivery_max_order_amount'
) AND country_code IS NULL;

-- Configurable per-currency / per-country maximum client order total for Cash at Delivery.

INSERT INTO public.application_configurations (
  config_key, config_name, description, data_type, number_value,
  min_value, max_value, country_code, status, version, tags
)
SELECT
  'cash_at_delivery_max_order_amount_xaf',
  'Cash at Delivery max order amount (XAF)',
  'Maximum client-payable order total in XAF eligible for Cash at Delivery (Cameroon, Gabon, CEMAC).',
  'number', 25000, 1000, 5000000, NULL, 'active', 1,
  ARRAY['orders', 'cash_at_delivery']
WHERE NOT EXISTS (
  SELECT 1 FROM public.application_configurations
  WHERE config_key = 'cash_at_delivery_max_order_amount_xaf' AND country_code IS NULL
);

INSERT INTO public.application_configurations (
  config_key, config_name, description, data_type, number_value,
  min_value, max_value, country_code, status, version, tags
)
SELECT
  'cash_at_delivery_max_order_amount_xof',
  'Cash at Delivery max order amount (XOF)',
  'Maximum client-payable order total in XOF eligible for Cash at Delivery.',
  'number', 25000, 1000, 5000000, NULL, 'active', 1,
  ARRAY['orders', 'cash_at_delivery']
WHERE NOT EXISTS (
  SELECT 1 FROM public.application_configurations
  WHERE config_key = 'cash_at_delivery_max_order_amount_xof' AND country_code IS NULL
);

INSERT INTO public.application_configurations (
  config_key, config_name, description, data_type, number_value,
  min_value, max_value, country_code, status, version, tags
)
SELECT
  'cash_at_delivery_max_order_amount_cad',
  'Cash at Delivery max order amount (CAD)',
  'Maximum client-payable order total in CAD eligible for Cash at Delivery.',
  'number', 150, 5, 10000, NULL, 'active', 1,
  ARRAY['orders', 'cash_at_delivery']
WHERE NOT EXISTS (
  SELECT 1 FROM public.application_configurations
  WHERE config_key = 'cash_at_delivery_max_order_amount_cad' AND country_code IS NULL
);

INSERT INTO public.application_configurations (
  config_key, config_name, description, data_type, number_value,
  min_value, max_value, country_code, status, version, tags
)
SELECT
  'cash_at_delivery_max_order_amount_usd',
  'Cash at Delivery max order amount (USD)',
  'Maximum client-payable order total in USD eligible for Cash at Delivery.',
  'number', 100, 5, 10000, NULL, 'active', 1,
  ARRAY['orders', 'cash_at_delivery']
WHERE NOT EXISTS (
  SELECT 1 FROM public.application_configurations
  WHERE config_key = 'cash_at_delivery_max_order_amount_usd' AND country_code IS NULL
);

INSERT INTO public.application_configurations (
  config_key, config_name, description, data_type, number_value,
  min_value, max_value, country_code, status, version, tags
)
SELECT
  'cash_at_delivery_max_order_amount_eur',
  'Cash at Delivery max order amount (EUR)',
  'Maximum client-payable order total in EUR eligible for Cash at Delivery.',
  'number', 100, 5, 10000, NULL, 'active', 1,
  ARRAY['orders', 'cash_at_delivery']
WHERE NOT EXISTS (
  SELECT 1 FROM public.application_configurations
  WHERE config_key = 'cash_at_delivery_max_order_amount_eur' AND country_code IS NULL
);

INSERT INTO public.application_configurations (
  config_key, config_name, description, data_type, number_value,
  min_value, max_value, country_code, status, version, tags
)
SELECT
  'cash_at_delivery_max_order_amount_cdf',
  'Cash at Delivery max order amount (CDF)',
  'Maximum client-payable order total in CDF eligible for Cash at Delivery.',
  'number', 120000, 5000, 50000000, NULL, 'active', 1,
  ARRAY['orders', 'cash_at_delivery']
WHERE NOT EXISTS (
  SELECT 1 FROM public.application_configurations
  WHERE config_key = 'cash_at_delivery_max_order_amount_cdf' AND country_code IS NULL
);

INSERT INTO public.application_configurations (
  config_key, config_name, description, data_type, number_value,
  min_value, max_value, country_code, status, version, tags
)
SELECT
  'cash_at_delivery_max_order_amount',
  'Cash at Delivery max order amount (default fallback)',
  'Fallback maximum client-payable order total eligible for Cash at Delivery when no currency or country override is configured.',
  'number', 25000, 5, 50000000, NULL, 'active', 1,
  ARRAY['orders', 'cash_at_delivery']
WHERE NOT EXISTS (
  SELECT 1 FROM public.application_configurations
  WHERE config_key = 'cash_at_delivery_max_order_amount' AND country_code IS NULL
);

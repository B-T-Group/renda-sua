UPDATE public.country_delivery_configs
SET config_value = '1',
    updated_at = NOW()
WHERE country_code = 'CA'
  AND config_key = 'per_km_delivery_fee';

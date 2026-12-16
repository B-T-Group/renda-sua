UPDATE public.country_delivery_configs
SET config_value = '23', updated_at = NOW()
WHERE country_code = 'CA' AND config_key = 'max_delivery_fee';

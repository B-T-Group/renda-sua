-- Canada client range is (max_delivery_fee - base) / per km.
-- $52 cap, $2 base, $1/km => 50 km. Was $23 (21 km).

INSERT INTO public.country_delivery_configs (country_code, config_key, config_value, data_type)
VALUES ('CA', 'max_delivery_fee', '52', 'number')
ON CONFLICT (country_code, config_key) DO UPDATE
SET config_value = EXCLUDED.config_value,
    data_type = EXCLUDED.data_type,
    updated_at = NOW();

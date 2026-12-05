-- Canada checkout rate. Range is (max_delivery_fee - base) / per km:
-- (52 - 2) / 0.70 ≈ 71 km. Was $1/km (50 km at the same cap).

UPDATE public.country_delivery_configs
SET config_value = '0.70',
    data_type = 'number',
    updated_at = NOW()
WHERE country_code = 'CA'
  AND config_key = 'per_km_delivery_fee';

-- Configurable commissions (12% CA/default, 7% Africa items, 5% all restaurants),
-- flat markup on business price (business_price * (1 + r)), end 0% launch promo,
-- and standardize all businesses to STANDARD (Samuel, 2026-12-19).
--
-- Idempotent. Historical business_launch_promo_slots, business_launch_promo_consumptions,
-- businesses.account_type, and business_account_type_history are preserved for audit
-- and future automatic sales-based progression.
SET LOCAL lock_timeout = '5s';

-- 1. Deactivate launch-promo configuration rows (keep historical slot tables intact).
UPDATE public.application_configurations
SET status = 'inactive',
    updated_at = NOW()
WHERE config_key IN (
  'launch_promo_business_limit',
  'launch_promo_zero_commission_orders',
  'launch_promo_identification_window_days'
)
  AND status = 'active';

-- 2. Seed configurable commission percentages (global fallbacks + per-country defaults).
-- Note: UNIQUE (config_key, country_code) allows multiple NULL country_code rows in Postgres,
-- so global fallback rows use WHERE NOT EXISTS for idempotency.
INSERT INTO public.application_configurations (
  config_key, config_name, description, data_type, number_value, country_code,
  tags, status, min_value, max_value
)
SELECT
  'item_commission_percentage',
  'Item Commission Percentage (Default)',
  'Default flat markup commission percentage on non-restaurant item sales (applied across all fulfillment types).',
  'number', 12.00, NULL,
  ARRAY['business', 'commission'], 'active', 0, 100
WHERE NOT EXISTS (
  SELECT 1 FROM public.application_configurations
  WHERE config_key = 'item_commission_percentage' AND country_code IS NULL
);

INSERT INTO public.application_configurations (
  config_key, config_name, description, data_type, number_value, country_code,
  tags, status, min_value, max_value
)
SELECT
  'restaurant_commission_percentage',
  'Restaurant Commission Percentage (Default)',
  'Default flat markup commission percentage on all items sold by restaurant locations (applied across all fulfillment types).',
  'number', 5.00, NULL,
  ARRAY['business', 'commission', 'restaurant'], 'active', 0, 100
WHERE NOT EXISTS (
  SELECT 1 FROM public.application_configurations
  WHERE config_key = 'restaurant_commission_percentage' AND country_code IS NULL
);

INSERT INTO public.application_configurations (
  config_key, config_name, description, data_type, number_value, country_code,
  tags, status, min_value, max_value
) VALUES
  ('item_commission_percentage', 'Item Commission Percentage (Canada)', 'Flat markup commission percentage on non-restaurant item sales in Canada.', 'number', 12.00, 'CA', ARRAY['business', 'commission'], 'active', 0, 100),
  ('item_commission_percentage', 'Item Commission Percentage (Cameroon)', 'Flat markup commission percentage on non-restaurant item sales in Cameroon.', 'number', 7.00, 'CM', ARRAY['business', 'commission'], 'active', 0, 100),
  ('item_commission_percentage', 'Item Commission Percentage (Gabon)', 'Flat markup commission percentage on non-restaurant item sales in Gabon.', 'number', 7.00, 'GA', ARRAY['business', 'commission'], 'active', 0, 100),
  ('item_commission_percentage', 'Item Commission Percentage (Togo)', 'Flat markup commission percentage on non-restaurant item sales in Togo.', 'number', 7.00, 'TG', ARRAY['business', 'commission'], 'active', 0, 100),
  ('item_commission_percentage', 'Item Commission Percentage (Benin)', 'Flat markup commission percentage on non-restaurant item sales in Benin.', 'number', 7.00, 'BJ', ARRAY['business', 'commission'], 'active', 0, 100),
  ('item_commission_percentage', 'Item Commission Percentage (Côte d''Ivoire)', 'Flat markup commission percentage on non-restaurant item sales in Côte d''Ivoire.', 'number', 7.00, 'CI', ARRAY['business', 'commission'], 'active', 0, 100),
  ('item_commission_percentage', 'Item Commission Percentage (Congo)', 'Flat markup commission percentage on non-restaurant item sales in Congo.', 'number', 7.00, 'CG', ARRAY['business', 'commission'], 'active', 0, 100),
  ('item_commission_percentage', 'Item Commission Percentage (DR Congo)', 'Flat markup commission percentage on non-restaurant item sales in DR Congo.', 'number', 7.00, 'CD', ARRAY['business', 'commission'], 'active', 0, 100)
ON CONFLICT (config_key, country_code) DO NOTHING;

-- 3. Standardize all existing businesses to STANDARD and clear lock-in timestamps.
WITH changed AS (
  SELECT id, account_type
  FROM public.businesses
  WHERE account_type <> 'STANDARD'
),
audit AS (
  INSERT INTO public.business_account_type_history (
    business_id, from_account_type, to_account_type, changed_by_user_id, change_source, reason
  )
  SELECT
    id,
    account_type,
    'STANDARD',
    NULL,
    'admin',
    'Tiered plans retired — all businesses standardized to STANDARD'
  FROM changed
  RETURNING business_id
)
UPDATE public.businesses
SET account_type = 'STANDARD',
    account_type_locked_until = NULL,
    updated_at = NOW()
WHERE account_type <> 'STANDARD'
   OR account_type_locked_until IS NOT NULL;

-- 4. Switch commission formula to flat markup: commission = net * r, buyer_price = net * (1 + r).
-- SQL mirror of COMMISSION_FORMULA in apps/backend/src/order-pricing/order-pricing.util.ts.
CREATE OR REPLACE FUNCTION public.rendasua_commission_formula()
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$ SELECT 'flat'::text $$;

-- Normalize free-text or ISO country codes consistently with normalizeBusinessCountryCode().
CREATE OR REPLACE FUNCTION public.rendasua_normalize_country_code(p_raw_country text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN p_raw_country IS NULL OR length(trim(p_raw_country)) = 0 THEN NULL
    WHEN length(trim(p_raw_country)) = 2 THEN upper(trim(p_raw_country))
    WHEN upper(trim(p_raw_country)) IN ('CAMEROON') THEN 'CM'
    WHEN upper(trim(p_raw_country)) IN ('GABON') THEN 'GA'
    WHEN upper(trim(p_raw_country)) IN ('TOGO') THEN 'TG'
    WHEN upper(trim(p_raw_country)) IN ('BENIN') THEN 'BJ'
    WHEN upper(trim(p_raw_country)) IN ('COTE D''IVOIRE', 'COTE D''IVOIRE (IVORY COAST)', 'IVORY COAST') THEN 'CI'
    WHEN upper(trim(p_raw_country)) IN ('CONGO', 'REPUBLIC OF THE CONGO', 'REPUBLIC OF CONGO', 'CONGO-BRAZZAVILLE') THEN 'CG'
    WHEN upper(trim(p_raw_country)) IN ('DEMOCRATIC REPUBLIC OF THE CONGO', 'DEMOCRATIC REPUBLIC OF CONGO', 'DR CONGO', 'DRC', 'RDC', 'RDC CONGO') THEN 'CD'
    WHEN upper(trim(p_raw_country)) = 'CANADA' THEN 'CA'
    ELSE upper(trim(p_raw_country))
  END;
$$;

-- Configurable commission rate (in basis points) for a country + restaurant flag.
-- Reads active application_configurations (country override -> global fallback -> defaults).
CREATE OR REPLACE FUNCTION public.rendasua_commission_bps_for(
  p_raw_country text,
  p_is_restaurant boolean
)
RETURNS integer
LANGUAGE sql
STABLE
AS $$
  WITH norm AS (
    SELECT
      public.rendasua_normalize_country_code(p_raw_country) AS country,
      coalesce(p_is_restaurant, false) AS is_restaurant,
      CASE
        WHEN coalesce(p_is_restaurant, false) THEN 'restaurant_commission_percentage'
        ELSE 'item_commission_percentage'
      END AS cfg_key
  ),
  cfg AS (
    SELECT
      norm.country,
      norm.is_restaurant,
      coalesce(
        (SELECT c.number_value
           FROM public.application_configurations c
          WHERE c.config_key = norm.cfg_key
            AND c.status = 'active'
            AND norm.country IS NOT NULL
            AND c.country_code = norm.country
          LIMIT 1),
        (SELECT c.number_value
           FROM public.application_configurations c
          WHERE c.config_key = norm.cfg_key
            AND c.status = 'active'
            AND c.country_code IS NULL
          LIMIT 1),
        CASE
          WHEN norm.is_restaurant THEN 5.00
          WHEN norm.country IN ('CM', 'GA', 'TG', 'BJ', 'CI', 'CG', 'CD') THEN 7.00
          ELSE 12.00
        END
      ) AS pct
    FROM norm
  )
  SELECT round(greatest(0, least(pct, 100)) * 100)::integer
  FROM cfg;
$$;

-- Location-level commission rate (bps): respects business_locations.is_restaurant
-- and resolves country from the location address (falling back to primary location / business address).
CREATE OR REPLACE FUNCTION public.rendasua_location_commission_bps(p_business_location_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
AS $$
  SELECT public.rendasua_commission_bps_for(
    coalesce(
      a.country,
      (SELECT pa.country
         FROM public.business_locations pbl
         JOIN public.addresses pa ON pa.id = pbl.address_id
        WHERE pbl.business_id = bl.business_id
          AND pbl.is_active = true
          AND pa.country IS NOT NULL
        ORDER BY pbl.is_primary DESC NULLS LAST
        LIMIT 1),
      (SELECT ba_addr.country
         FROM public.business_addresses ba
         JOIN public.addresses ba_addr ON ba_addr.id = ba.address_id
        WHERE ba.business_id = bl.business_id
          AND ba_addr.country IS NOT NULL
        LIMIT 1)
    ),
    coalesce(bl.is_restaurant, false)
  )
  FROM public.business_locations bl
  LEFT JOIN public.addresses a ON a.id = bl.address_id
  WHERE bl.id = p_business_location_id;
$$;

-- Business-level commission rate (bps): uses the primary active location's restaurant flag and country.
CREATE OR REPLACE FUNCTION public.rendasua_item_commission_bps(p_business_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
AS $$
  WITH primary_loc AS (
    SELECT bl.is_restaurant, a.country
    FROM public.business_locations bl
    LEFT JOIN public.addresses a ON a.id = bl.address_id
    WHERE bl.business_id = p_business_id
      AND bl.is_active = true
    ORDER BY bl.is_primary DESC NULLS LAST
    LIMIT 1
  ),
  fallback_addr AS (
    SELECT a.country
    FROM public.business_addresses ba
    JOIN public.addresses a ON a.id = ba.address_id
    WHERE ba.business_id = p_business_id
      AND a.country IS NOT NULL
    LIMIT 1
  )
  SELECT public.rendasua_commission_bps_for(
    coalesce((SELECT country FROM primary_loc), (SELECT country FROM fallback_addr)),
    coalesce((SELECT is_restaurant FROM primary_loc), false)
  );
$$;

-- Inventory listing commission rate (bps): location-aware (restaurant locations get restaurant rate).
CREATE OR REPLACE FUNCTION public.business_inventory_commission_bps(
  business_inventory_row public.business_inventory
)
RETURNS integer
LANGUAGE sql
STABLE
AS $$
  SELECT public.rendasua_location_commission_bps(business_inventory_row.business_location_id);
$$;

-- Pickup / eat-in uses the exact same rate as delivery (no separate 6% pickup rate).
CREATE OR REPLACE FUNCTION public.business_inventory_client_pickup_price(
  business_inventory_row public.business_inventory
)
RETURNS numeric
LANGUAGE sql
STABLE
AS $$
  SELECT public.business_inventory_client_price(business_inventory_row);
$$;

COMMENT ON FUNCTION public.business_inventory_client_pickup_price(public.business_inventory) IS
  'Hasura computed field client_pickup_price: same rate as delivery (all fulfillment types share item/restaurant rate).';

-- 5. Keep stored business_inventory.buyer_price in sync when is_restaurant or commission configs change.
DROP TRIGGER IF EXISTS trg_business_locations_refresh_buyer_prices ON public.business_locations;
CREATE TRIGGER trg_business_locations_refresh_buyer_prices
  AFTER INSERT OR DELETE OR UPDATE OF business_id, is_active, is_primary, address_id, is_restaurant
  ON public.business_locations
  FOR EACH ROW EXECUTE FUNCTION public.rendasua_refresh_buyer_prices_for_business_fk();

CREATE OR REPLACE FUNCTION public.rendasua_refresh_buyer_prices_for_app_config()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF (TG_OP = 'DELETE' AND OLD.config_key IN ('item_commission_percentage', 'restaurant_commission_percentage'))
     OR (TG_OP IN ('INSERT', 'UPDATE') AND NEW.config_key IN ('item_commission_percentage', 'restaurant_commission_percentage')) THEN
    PERFORM public.rendasua_refresh_buyer_prices();
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_app_configs_refresh_buyer_prices ON public.application_configurations;
CREATE TRIGGER trg_app_configs_refresh_buyer_prices
  AFTER INSERT OR DELETE OR UPDATE OF number_value, status, country_code
  ON public.application_configurations
  FOR EACH ROW EXECUTE FUNCTION public.rendasua_refresh_buyer_prices_for_app_config();

-- 6. Recalculate stored buyer_price for every existing listing under the new flat formula and rates.
DO $$
DECLARE
  v_rows integer;
BEGIN
  v_rows := public.rendasua_refresh_buyer_prices();
  RAISE NOTICE 'buyer_price refreshed for % listings', v_rows;
END;
$$;

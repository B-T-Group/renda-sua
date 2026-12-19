-- Rollback configurable commissions, flat formula, and launch promo deactivation.
SET LOCAL lock_timeout = '5s';

DROP TRIGGER IF EXISTS trg_app_configs_refresh_buyer_prices ON public.application_configurations;
DROP FUNCTION IF EXISTS public.rendasua_refresh_buyer_prices_for_app_config();

DROP TRIGGER IF EXISTS trg_business_locations_refresh_buyer_prices ON public.business_locations;
CREATE TRIGGER trg_business_locations_refresh_buyer_prices
  AFTER INSERT OR DELETE OR UPDATE OF business_id, is_active, is_primary, address_id
  ON public.business_locations
  FOR EACH ROW EXECUTE FUNCTION public.rendasua_refresh_buyer_prices_for_business_fk();

CREATE OR REPLACE FUNCTION public.rendasua_commission_formula()
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$ SELECT 'gross_up'::text $$;

CREATE OR REPLACE FUNCTION public.rendasua_item_commission_bps(p_business_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
AS $$
  WITH biz AS (
    SELECT upper(coalesce(b.account_type, 'STANDARD')) AS account_type,
      coalesce(
        (SELECT a.country FROM public.business_locations bl
           JOIN public.addresses a ON a.id = bl.address_id
          WHERE bl.business_id = b.id AND bl.is_active = true AND a.country IS NOT NULL
          ORDER BY bl.is_primary DESC NULLS LAST
          LIMIT 1),
        (SELECT a.country FROM public.business_addresses ba
           JOIN public.addresses a ON a.id = ba.address_id
          WHERE ba.business_id = b.id AND a.country IS NOT NULL
          LIMIT 1)
      ) AS raw_country
    FROM public.businesses b
    WHERE b.id = p_business_id
  ), norm AS (
    SELECT account_type,
      CASE
        WHEN length(trim(raw_country)) = 2 THEN upper(trim(raw_country))
        WHEN upper(trim(raw_country)) IN ('CAMEROON') THEN 'CM'
        WHEN upper(trim(raw_country)) IN ('GABON') THEN 'GA'
        WHEN upper(trim(raw_country)) IN ('TOGO') THEN 'TG'
        WHEN upper(trim(raw_country)) IN ('BENIN') THEN 'BJ'
        WHEN upper(trim(raw_country)) IN ('COTE D''IVOIRE', 'COTE D''IVOIRE (IVORY COAST)', 'IVORY COAST') THEN 'CI'
        WHEN upper(trim(raw_country)) IN ('CONGO', 'REPUBLIC OF THE CONGO', 'REPUBLIC OF CONGO', 'CONGO-BRAZZAVILLE') THEN 'CG'
        WHEN upper(trim(raw_country)) IN ('DEMOCRATIC REPUBLIC OF THE CONGO', 'DEMOCRATIC REPUBLIC OF CONGO', 'DR CONGO', 'DRC', 'RDC', 'RDC CONGO') THEN 'CD'
        WHEN upper(trim(raw_country)) = 'CANADA' THEN 'CA'
        ELSE upper(trim(raw_country))
      END AS country
    FROM biz
  )
  SELECT CASE
    WHEN country IN ('CM', 'GA', 'TG', 'BJ', 'CI', 'CG', 'CD') THEN
      CASE account_type WHEN 'PREMIUM' THEN 1200 WHEN 'ELITE' THEN 1500 ELSE 700 END
    ELSE
      CASE account_type WHEN 'PREMIUM' THEN 1500 WHEN 'ELITE' THEN 2000 ELSE 1200 END
  END
  FROM norm;
$$;

CREATE OR REPLACE FUNCTION public.business_inventory_commission_bps(
  business_inventory_row public.business_inventory
)
RETURNS integer
LANGUAGE sql
STABLE
AS $$
  SELECT public.rendasua_item_commission_bps(bl.business_id)
  FROM public.business_locations bl
  WHERE bl.id = business_inventory_row.business_location_id;
$$;

CREATE OR REPLACE FUNCTION public.business_inventory_client_pickup_price(
  business_inventory_row public.business_inventory
)
RETURNS numeric
LANGUAGE sql
STABLE
AS $$
  SELECT public.rendasua_client_price(
    business_inventory_row.selling_price,
    public.rendasua_pickup_commission_bps(),
    (SELECT i.currency FROM public.items i WHERE i.id = business_inventory_row.item_id)
  );
$$;

DROP FUNCTION IF EXISTS public.rendasua_location_commission_bps(uuid);
DROP FUNCTION IF EXISTS public.rendasua_commission_bps_for(text, boolean);
DROP FUNCTION IF EXISTS public.rendasua_normalize_country_code(text);

DELETE FROM public.application_configurations
WHERE config_key IN ('item_commission_percentage', 'restaurant_commission_percentage');

UPDATE public.application_configurations
SET status = 'active', updated_at = NOW()
WHERE config_key IN (
  'launch_promo_business_limit',
  'launch_promo_zero_commission_orders',
  'launch_promo_identification_window_days'
)
  AND status = 'inactive';

SELECT public.rendasua_refresh_buyer_prices();

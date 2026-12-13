-- Net pricing price migration (Samuel 2026-12-12): every stored buyer price becomes the
-- MERCHANT (net) price = old price x (1 - the business's current commission rate for its
-- plan and country), rounded to the currency minor unit (XAF/XOF whole units).
--
-- Converted columns (all are merchant-entered prices that checkout reads):
--   business_inventory.selling_price
--   business_inventory_variant_price_overrides.selling_price
--   item_variants.price (catalog variant price, used when no location override)
--
-- Safety:
--   * Every row is snapshotted in public.price_migration_backups (old and new price, rate,
--     currency) BEFORE it is changed; the primary key (table_name, row_id) means a row is
--     snapshotted once, and applied_at means it is converted once. Re-running is a no-op.
--   * A row is only converted while it still holds the snapshotted old price.
--   * down.sql restores the old price for rows still at the migrated price.
--   * Counts are logged with RAISE NOTICE.
-- Depends on 20261212213000_order_net_pricing_columns (rendasua_item_commission_bps).
-- Must ship in the same release as the net-pricing backend: see the PR for the deploy order.
SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS public.price_migration_backups (
  table_name text NOT NULL,
  row_id uuid NOT NULL,
  column_name text NOT NULL,
  old_price numeric(12, 2) NOT NULL,
  new_price numeric(12, 2) NOT NULL,
  commission_bps integer NOT NULL,
  currency text,
  snapshotted_at timestamptz NOT NULL DEFAULT now(),
  applied_at timestamptz,
  PRIMARY KEY (table_name, row_id)
);
COMMENT ON TABLE public.price_migration_backups IS
  'Net pricing migration 20261212223000: old buyer price and new merchant price per row. Source of truth for rollback.';

-- Merchant (net) price from an old buyer price: old x (1 - bps/10000), minor-unit half-up.
CREATE OR REPLACE FUNCTION public.rendasua_merchant_net_price(
  p_old_price numeric,
  p_bps integer,
  p_currency text
)
RETURNS numeric
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN p_old_price IS NULL THEN NULL
    WHEN upper(coalesce(p_currency, '')) IN ('XAF', 'XOF') THEN
      round(round(p_old_price) * (10000 - least(greatest(coalesce(p_bps, 0), 0), 9999)) / 10000.0)
    ELSE
      round(round(p_old_price * 100) * (10000 - least(greatest(coalesce(p_bps, 0), 0), 9999)) / 10000.0) / 100.0
  END;
$$;

-- Exact buyer price after migration (Samuel 2026-12-12, gross-up): the buyer price must not
-- move by even 1 minor unit. net x r/(1-r) cannot reach every old price after rounding (two
-- old prices can share one net price), so each converted row keeps its old buyer price and
-- rate as an anchor. Checkout and the inventory API charge the anchor while the price is
-- untouched and the rate unchanged; editing the price clears it (trigger below).
ALTER TABLE public.business_inventory
  ADD COLUMN IF NOT EXISTS legacy_client_price numeric(12, 2),
  ADD COLUMN IF NOT EXISTS legacy_commission_bps integer;
ALTER TABLE public.business_inventory_variant_price_overrides
  ADD COLUMN IF NOT EXISTS legacy_client_price numeric(12, 2),
  ADD COLUMN IF NOT EXISTS legacy_commission_bps integer;
ALTER TABLE public.item_variants
  ADD COLUMN IF NOT EXISTS legacy_client_price numeric(12, 2),
  ADD COLUMN IF NOT EXISTS legacy_commission_bps integer;

CREATE OR REPLACE FUNCTION public.rendasua_clear_legacy_client_price()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_TABLE_NAME = 'item_variants' THEN
    IF NEW.price IS DISTINCT FROM OLD.price THEN
      NEW.legacy_client_price := NULL;
      NEW.legacy_commission_bps := NULL;
    END IF;
  ELSIF NEW.selling_price IS DISTINCT FROM OLD.selling_price THEN
    NEW.legacy_client_price := NULL;
    NEW.legacy_commission_bps := NULL;
  END IF;
  RETURN NEW;
END;
$$;

-- The conversion below sets price and anchor together, so the triggers go on afterwards.
DROP TRIGGER IF EXISTS trg_business_inventory_clear_legacy_client_price ON public.business_inventory;
DROP TRIGGER IF EXISTS trg_variant_overrides_clear_legacy_client_price ON public.business_inventory_variant_price_overrides;
DROP TRIGGER IF EXISTS trg_item_variants_clear_legacy_client_price ON public.item_variants;

DO $$
DECLARE
  v_snap_inv integer;
  v_snap_ovr integer;
  v_snap_var integer;
  v_inv integer;
  v_ovr integer;
  v_var integer;
BEGIN
  -- 1. Snapshot (once per row).
  INSERT INTO public.price_migration_backups
    (table_name, row_id, column_name, old_price, new_price, commission_bps, currency)
  SELECT 'business_inventory', bi.id, 'selling_price', bi.selling_price,
         public.rendasua_merchant_net_price(bi.selling_price, x.bps, x.currency), x.bps, x.currency
  FROM public.business_inventory bi
  JOIN public.business_locations bl ON bl.id = bi.business_location_id
  CROSS JOIN LATERAL (
    SELECT public.rendasua_item_commission_bps(bl.business_id) AS bps,
           (SELECT i.currency FROM public.items i WHERE i.id = bi.item_id) AS currency
  ) x
  WHERE bi.selling_price IS NOT NULL AND x.bps IS NOT NULL
  ON CONFLICT (table_name, row_id) DO NOTHING;
  GET DIAGNOSTICS v_snap_inv = ROW_COUNT;

  INSERT INTO public.price_migration_backups
    (table_name, row_id, column_name, old_price, new_price, commission_bps, currency)
  SELECT 'business_inventory_variant_price_overrides', o.id, 'selling_price', o.selling_price,
         public.rendasua_merchant_net_price(o.selling_price, x.bps, x.currency), x.bps, x.currency
  FROM public.business_inventory_variant_price_overrides o
  JOIN public.business_inventory bi ON bi.id = o.business_inventory_id
  JOIN public.business_locations bl ON bl.id = bi.business_location_id
  CROSS JOIN LATERAL (
    SELECT public.rendasua_item_commission_bps(bl.business_id) AS bps,
           (SELECT i.currency FROM public.items i WHERE i.id = bi.item_id) AS currency
  ) x
  WHERE o.selling_price IS NOT NULL AND x.bps IS NOT NULL
  ON CONFLICT (table_name, row_id) DO NOTHING;
  GET DIAGNOSTICS v_snap_ovr = ROW_COUNT;

  INSERT INTO public.price_migration_backups
    (table_name, row_id, column_name, old_price, new_price, commission_bps, currency)
  SELECT 'item_variants', v.id, 'price', v.price,
         public.rendasua_merchant_net_price(v.price, x.bps, i.currency), x.bps, i.currency
  FROM public.item_variants v
  JOIN public.items i ON i.id = v.item_id
  CROSS JOIN LATERAL (SELECT public.rendasua_item_commission_bps(i.business_id) AS bps) x
  WHERE v.price IS NOT NULL AND i.business_id IS NOT NULL AND x.bps IS NOT NULL
  ON CONFLICT (table_name, row_id) DO NOTHING;
  GET DIAGNOSTICS v_snap_var = ROW_COUNT;

  -- 2. Apply once, only while the row still holds its snapshotted old price.
  WITH done AS (
    UPDATE public.business_inventory bi
    SET selling_price = b.new_price, updated_at = now(),
        legacy_client_price = b.old_price, legacy_commission_bps = b.commission_bps
    FROM public.price_migration_backups b
    WHERE b.table_name = 'business_inventory' AND b.row_id = bi.id
      AND b.applied_at IS NULL AND bi.selling_price = b.old_price
    RETURNING b.row_id
  )
  UPDATE public.price_migration_backups b SET applied_at = now()
  FROM done WHERE b.table_name = 'business_inventory' AND b.row_id = done.row_id;
  GET DIAGNOSTICS v_inv = ROW_COUNT;

  WITH done AS (
    UPDATE public.business_inventory_variant_price_overrides o
    SET selling_price = b.new_price,
        legacy_client_price = b.old_price, legacy_commission_bps = b.commission_bps
    FROM public.price_migration_backups b
    WHERE b.table_name = 'business_inventory_variant_price_overrides' AND b.row_id = o.id
      AND b.applied_at IS NULL AND o.selling_price = b.old_price
    RETURNING b.row_id
  )
  UPDATE public.price_migration_backups b SET applied_at = now()
  FROM done WHERE b.table_name = 'business_inventory_variant_price_overrides' AND b.row_id = done.row_id;
  GET DIAGNOSTICS v_ovr = ROW_COUNT;

  WITH done AS (
    UPDATE public.item_variants v
    SET price = b.new_price,
        legacy_client_price = b.old_price, legacy_commission_bps = b.commission_bps
    FROM public.price_migration_backups b
    WHERE b.table_name = 'item_variants' AND b.row_id = v.id
      AND b.applied_at IS NULL AND v.price = b.old_price
    RETURNING b.row_id
  )
  UPDATE public.price_migration_backups b SET applied_at = now()
  FROM done WHERE b.table_name = 'item_variants' AND b.row_id = done.row_id;
  GET DIAGNOSTICS v_var = ROW_COUNT;

  RAISE NOTICE 'net price migration: snapshotted inventory=% overrides=% variants=%; converted inventory=% overrides=% variants=%',
    v_snap_inv, v_snap_ovr, v_snap_var, v_inv, v_ovr, v_var;
END $$;

CREATE TRIGGER trg_business_inventory_clear_legacy_client_price
  BEFORE UPDATE OF selling_price ON public.business_inventory
  FOR EACH ROW EXECUTE FUNCTION public.rendasua_clear_legacy_client_price();
CREATE TRIGGER trg_variant_overrides_clear_legacy_client_price
  BEFORE UPDATE OF selling_price ON public.business_inventory_variant_price_overrides
  FOR EACH ROW EXECUTE FUNCTION public.rendasua_clear_legacy_client_price();
CREATE TRIGGER trg_item_variants_clear_legacy_client_price
  BEFORE UPDATE OF price ON public.item_variants
  FOR EACH ROW EXECUTE FUNCTION public.rendasua_clear_legacy_client_price();

-- Buyer price with the legacy anchor (mirrors anchoredUnitCommissionMinor in
-- apps/backend/src/order-pricing/order-pricing.util.ts): the anchor applies only with the
-- gross-up formula, an unchanged rate, and within 1 minor unit of the formula price.
CREATE OR REPLACE FUNCTION public.rendasua_anchored_client_price(
  p_price numeric,
  p_bps integer,
  p_currency text,
  p_legacy_client_price numeric,
  p_legacy_bps integer
)
RETURNS numeric
LANGUAGE sql
STABLE
AS $$
  SELECT CASE
    WHEN p_legacy_client_price IS NOT NULL
      AND p_legacy_bps IS NOT NULL
      AND p_bps IS NOT NULL
      AND p_bps > 0
      AND p_legacy_bps = p_bps
      AND public.rendasua_commission_formula() = 'gross_up'
      AND p_legacy_client_price >= p_price
      AND abs(p_legacy_client_price - public.rendasua_client_price(p_price, p_bps, p_currency))
          <= CASE WHEN upper(coalesce(p_currency, '')) IN ('XAF', 'XOF') THEN 1 ELSE 0.01 END
      THEN p_legacy_client_price
    ELSE public.rendasua_client_price(p_price, p_bps, p_currency)
  END;
$$;

CREATE OR REPLACE FUNCTION public.business_inventory_client_price(
  business_inventory_row public.business_inventory
)
RETURNS numeric
LANGUAGE sql
STABLE
AS $$
  SELECT public.rendasua_anchored_client_price(
    business_inventory_row.selling_price,
    public.business_inventory_commission_bps(business_inventory_row),
    (SELECT i.currency FROM public.items i WHERE i.id = business_inventory_row.item_id),
    business_inventory_row.legacy_client_price,
    business_inventory_row.legacy_commission_bps
  );
$$;

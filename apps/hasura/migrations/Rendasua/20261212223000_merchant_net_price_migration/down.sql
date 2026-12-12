-- Restore old buyer prices for rows still at the migrated merchant price, then drop the backup.
SET LOCAL lock_timeout = '5s';
-- Put back the plain computed field from 20261212213000 before dropping the anchor columns.
CREATE OR REPLACE FUNCTION public.business_inventory_client_price(
  business_inventory_row public.business_inventory
)
RETURNS numeric
LANGUAGE sql
STABLE
AS $$
  SELECT public.rendasua_client_price(
    business_inventory_row.selling_price,
    public.business_inventory_commission_bps(business_inventory_row),
    (SELECT i.currency FROM public.items i WHERE i.id = business_inventory_row.item_id)
  );
$$;
DROP FUNCTION IF EXISTS public.rendasua_anchored_client_price(numeric, integer, text, numeric, integer);
DROP TRIGGER IF EXISTS trg_business_inventory_clear_legacy_client_price ON public.business_inventory;
DROP TRIGGER IF EXISTS trg_variant_overrides_clear_legacy_client_price ON public.business_inventory_variant_price_overrides;
DROP TRIGGER IF EXISTS trg_item_variants_clear_legacy_client_price ON public.item_variants;
DROP FUNCTION IF EXISTS public.rendasua_clear_legacy_client_price();
DO $$
DECLARE v_inv integer; v_ovr integer; v_var integer;
BEGIN
  UPDATE public.business_inventory bi
  SET selling_price = b.old_price, updated_at = now()
  FROM public.price_migration_backups b
  WHERE b.table_name = 'business_inventory' AND b.row_id = bi.id
    AND b.applied_at IS NOT NULL AND bi.selling_price = b.new_price;
  GET DIAGNOSTICS v_inv = ROW_COUNT;

  UPDATE public.business_inventory_variant_price_overrides o
  SET selling_price = b.old_price
  FROM public.price_migration_backups b
  WHERE b.table_name = 'business_inventory_variant_price_overrides' AND b.row_id = o.id
    AND b.applied_at IS NOT NULL AND o.selling_price = b.new_price;
  GET DIAGNOSTICS v_ovr = ROW_COUNT;

  UPDATE public.item_variants v
  SET price = b.old_price
  FROM public.price_migration_backups b
  WHERE b.table_name = 'item_variants' AND b.row_id = v.id
    AND b.applied_at IS NOT NULL AND v.price = b.new_price;
  GET DIAGNOSTICS v_var = ROW_COUNT;

  RAISE NOTICE 'net price migration rollback: restored inventory=% overrides=% variants=%', v_inv, v_ovr, v_var;
END $$;
DROP TABLE IF EXISTS public.price_migration_backups;
DROP FUNCTION IF EXISTS public.rendasua_merchant_net_price(numeric, integer, text);
ALTER TABLE public.business_inventory
  DROP COLUMN IF EXISTS legacy_client_price,
  DROP COLUMN IF EXISTS legacy_commission_bps;
ALTER TABLE public.business_inventory_variant_price_overrides
  DROP COLUMN IF EXISTS legacy_client_price,
  DROP COLUMN IF EXISTS legacy_commission_bps;
ALTER TABLE public.item_variants
  DROP COLUMN IF EXISTS legacy_client_price,
  DROP COLUMN IF EXISTS legacy_commission_bps;

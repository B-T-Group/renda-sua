-- When a location's main stock row (item_variant_id IS NULL) is inserted for an item that
-- already has options, create that location's option stock rows in the same statement.
--
-- Same shape the first-order path (VariantInventoryService.copyIfMissing) now uses:
-- each option starts with what the main row has available (quantity - reserved, never below 0),
-- nothing reserved, and the main row's price, cost, reorder settings and on/off state.
-- Shoppers see the same per-option availability as before (a missing row already showed the
-- main row's available count), and no reservation is copied onto a row no order points at.
--
-- Idempotent: ON CONFLICT on the (location, item, variant) partial unique index, so a row
-- created by seedFromParentStock, a commerce import or the first-order path is left alone,
-- and the first-order path finds this row instead of inserting a duplicate.
-- No backfill: existing locations keep today's behaviour until an option row is created.

CREATE OR REPLACE FUNCTION public.business_inventory_seed_option_rows()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.item_variant_id IS NOT NULL THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.business_inventory (
    business_location_id,
    item_id,
    item_variant_id,
    quantity,
    reserved_quantity,
    selling_price,
    unit_cost,
    reorder_point,
    reorder_quantity,
    is_active
  )
  SELECT
    NEW.business_location_id,
    NEW.item_id,
    variant.id,
    GREATEST(COALESCE(NEW.quantity, 0) - COALESCE(NEW.reserved_quantity, 0), 0),
    0,
    NEW.selling_price,
    NEW.unit_cost,
    NEW.reorder_point,
    NEW.reorder_quantity,
    COALESCE(NEW.is_active, true)
  FROM public.item_variants variant
  WHERE variant.item_id = NEW.item_id
    AND variant.is_active IS DISTINCT FROM false
  ON CONFLICT (business_location_id, item_id, item_variant_id)
    WHERE item_variant_id IS NOT NULL
    DO NOTHING;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.business_inventory_seed_option_rows() IS
  'Creates option stock rows for a new location main row (same shape as the first-order path).';

DROP TRIGGER IF EXISTS business_inventory_seed_option_rows ON public.business_inventory;

CREATE TRIGGER business_inventory_seed_option_rows
  AFTER INSERT ON public.business_inventory
  FOR EACH ROW
  WHEN (NEW.item_variant_id IS NULL)
  EXECUTE FUNCTION public.business_inventory_seed_option_rows();

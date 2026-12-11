-- Product titles are limited to 80 characters (Samuel, 2026-12-11). The backend validates
-- and shortens titles; this trigger closes the direct-GraphQL gap (the business role can
-- write items.name through Hasura).
--
-- Deliberately NOT a CHECK constraint: a few existing titles are already longer, and a
-- CHECK would be re-evaluated (and fail) on every unrelated update of those rows. The
-- triggers below only look at a NEW row, or at an UPDATE that changes the name, so legacy
-- long titles keep working until someone edits the title itself.
-- Keep 80 in step with PRODUCT_TITLE_MAX_LENGTH (apps/backend/src/common/product-title.ts).
CREATE OR REPLACE FUNCTION public.items_assert_name_length()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF char_length(btrim(NEW.name)) > 80 THEN
    RAISE EXCEPTION 'ITEM_TITLE_TOO_LONG: item title is % characters (maximum 80)',
      char_length(btrim(NEW.name))
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_items_name_length_insert ON public.items;
CREATE TRIGGER trg_items_name_length_insert
  BEFORE INSERT ON public.items
  FOR EACH ROW
  EXECUTE PROCEDURE public.items_assert_name_length();

DROP TRIGGER IF EXISTS trg_items_name_length_update ON public.items;
CREATE TRIGGER trg_items_name_length_update
  BEFORE UPDATE OF name ON public.items
  FOR EACH ROW
  WHEN (btrim(NEW.name) IS DISTINCT FROM btrim(OLD.name))
  EXECUTE PROCEDURE public.items_assert_name_length();

COMMENT ON FUNCTION public.items_assert_name_length() IS
  'Rejects a new or changed items.name longer than 80 characters (trimmed). Existing longer titles are untouched until the name changes.';

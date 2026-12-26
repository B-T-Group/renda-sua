DROP TABLE IF EXISTS public.item_url_imports;
DROP INDEX IF EXISTS public.idx_items_business_normalized_name;
ALTER TABLE public.items DROP COLUMN IF EXISTS normalized_name;
ALTER TABLE public.item_images DROP COLUMN IF EXISTS is_url_imported;

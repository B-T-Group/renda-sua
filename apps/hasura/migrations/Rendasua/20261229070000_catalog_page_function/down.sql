SET LOCAL lock_timeout = '5s';
DROP FUNCTION IF EXISTS public.catalog_page(jsonb);
DROP FUNCTION IF EXISTS public.catalog_rep_score(public.catalog_listings, jsonb, jsonb);
ALTER TABLE public.catalog_locations DROP COLUMN IF EXISTS region_key;
DROP FUNCTION IF EXISTS public.catalog_haversine_m(float8, float8, float8, float8);
DROP FUNCTION IF EXISTS public.catalog_region_key(text, text, text);
DROP FUNCTION IF EXISTS public.catalog_region_part(text, boolean);

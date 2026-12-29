ALTER TABLE public.businesses DROP CONSTRAINT IF EXISTS businesses_website_url_chk;
ALTER TABLE public.businesses DROP COLUMN IF EXISTS website_url;

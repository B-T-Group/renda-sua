-- Optional business website, captured at business signup or later from settings / the to-do card.
-- Stored at the business level: a website belongs to the brand, and every location's
-- store info shows the same one. NULL = not provided (the to-do card asks for it).
ALTER TABLE public.businesses
  ADD COLUMN IF NOT EXISTS website_url text NULL;

ALTER TABLE public.businesses
  DROP CONSTRAINT IF EXISTS businesses_website_url_chk;
ALTER TABLE public.businesses
  ADD CONSTRAINT businesses_website_url_chk CHECK (
    website_url IS NULL
    OR (char_length(website_url) <= 500 AND website_url ~* '^https?://')
  );

COMMENT ON COLUMN public.businesses.website_url IS
  'Optional business website, normalized by the backend to an absolute http(s) URL (max 500 chars). Shown to shoppers only in the store info sheet / info section.';

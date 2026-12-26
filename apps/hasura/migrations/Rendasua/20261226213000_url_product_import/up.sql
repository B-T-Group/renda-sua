-- URL product import: provenance tracking, normalized item name index, and item_images.is_url_imported flag.
-- Provenance table is written and queried only by the backend (admin secret).

ALTER TABLE public.item_images
  ADD COLUMN IF NOT EXISTS is_url_imported boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.item_images.is_url_imported IS
  'True when this image was imported from an external product URL. AI image cleanup is disabled for URL-imported images.';

ALTER TABLE public.items
  ADD COLUMN IF NOT EXISTS normalized_name text
    GENERATED ALWAYS AS (lower(btrim(name))) STORED;

COMMENT ON COLUMN public.items.normalized_name IS
  'Stored lower(btrim(name)) generated column for indexed business-wide duplicate detection (including drafts).';

CREATE INDEX IF NOT EXISTS idx_items_business_normalized_name
  ON public.items (business_id, normalized_name);

CREATE TABLE IF NOT EXISTS public.item_url_imports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  item_id uuid NULL REFERENCES public.items(id) ON DELETE SET NULL,
  business_image_id uuid NULL REFERENCES public.item_images(id) ON DELETE SET NULL,
  fingerprint text NOT NULL,
  source_url text NOT NULL,
  product_url text NULL,
  sku text NULL,
  extracted_name text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT item_url_imports_business_fingerprint_key UNIQUE (business_id, fingerprint)
);

COMMENT ON TABLE public.item_url_imports IS
  'Tracks products imported from external URLs per business to prevent duplicate imports and disable AI image cleanup. Backend/admin only.';

CREATE INDEX IF NOT EXISTS idx_item_url_imports_business_id
  ON public.item_url_imports (business_id);

CREATE INDEX IF NOT EXISTS idx_item_url_imports_item_id
  ON public.item_url_imports (item_id)
  WHERE item_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_item_url_imports_business_image_id
  ON public.item_url_imports (business_image_id)
  WHERE business_image_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_item_url_imports_business_sku
  ON public.item_url_imports (business_id, lower(btrim(sku)))
  WHERE sku IS NOT NULL;

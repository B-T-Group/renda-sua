DROP INDEX IF EXISTS public.idx_rental_listing_ai_reviews_pending_suggestions;
ALTER TABLE public.rental_listing_ai_reviews
  DROP COLUMN IF EXISTS suggestion_resolved_at,
  DROP COLUMN IF EXISTS suggestion_resolution;

DROP INDEX IF EXISTS public.idx_item_ai_reviews_pending_suggestions;
ALTER TABLE public.item_ai_reviews
  DROP COLUMN IF EXISTS suggestion_resolved_at,
  DROP COLUMN IF EXISTS suggestion_resolution;

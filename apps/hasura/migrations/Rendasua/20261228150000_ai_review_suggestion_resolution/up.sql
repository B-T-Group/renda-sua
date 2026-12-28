-- Track optional non-blocking AI suggestion resolution on approved and proposal reviews.
ALTER TABLE public.item_ai_reviews
  ADD COLUMN IF NOT EXISTS suggestion_resolution text NULL
    CONSTRAINT item_ai_reviews_suggestion_resolution_check
    CHECK (suggestion_resolution IN ('pending', 'accepted', 'dismissed')),
  ADD COLUMN IF NOT EXISTS suggestion_resolved_at timestamptz NULL;

COMMENT ON COLUMN public.item_ai_reviews.suggestion_resolution IS
  'Resolution state for AI suggestions on this review: pending | accepted | dismissed | NULL (no pending suggestions)';

CREATE INDEX IF NOT EXISTS idx_item_ai_reviews_pending_suggestions
  ON public.item_ai_reviews (item_id, created_at DESC)
  WHERE suggestion_resolution = 'pending';

ALTER TABLE public.rental_listing_ai_reviews
  ADD COLUMN IF NOT EXISTS suggestion_resolution text NULL
    CONSTRAINT rental_listing_ai_reviews_suggestion_resolution_check
    CHECK (suggestion_resolution IN ('pending', 'accepted', 'dismissed')),
  ADD COLUMN IF NOT EXISTS suggestion_resolved_at timestamptz NULL;

COMMENT ON COLUMN public.rental_listing_ai_reviews.suggestion_resolution IS
  'Resolution state for AI suggestions on this review: pending | accepted | dismissed | NULL (no pending suggestions)';

CREATE INDEX IF NOT EXISTS idx_rental_listing_ai_reviews_pending_suggestions
  ON public.rental_listing_ai_reviews (listing_id, created_at DESC)
  WHERE suggestion_resolution = 'pending';

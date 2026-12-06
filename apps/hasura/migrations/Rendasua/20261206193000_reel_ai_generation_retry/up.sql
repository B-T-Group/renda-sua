-- Merchant-triggered retry of a failed AI reel generation.
-- generation_retry_count counts user-initiated retries after the first attempt.
-- processing_error_category is the client-safe failure class; raw provider
-- text stays in processing_error for admin/server use only.

ALTER TABLE public.reels
  ADD COLUMN IF NOT EXISTS generation_retry_count integer NOT NULL DEFAULT 0
    CHECK (generation_retry_count >= 0),
  ADD COLUMN IF NOT EXISTS processing_error_category text NULL
    CHECK (
      processing_error_category IS NULL
      OR processing_error_category IN (
        'provider_quota',
        'provider_unavailable',
        'content_rejected',
        'other'
      )
    );

COMMENT ON COLUMN public.reels.generation_retry_count IS
  'User-initiated AI generation retries for this reel. Provider failures are retried without charging tokens.';
COMMENT ON COLUMN public.reels.processing_error_category IS
  'Client-safe failure category. Raw provider errors stay in processing_error.';

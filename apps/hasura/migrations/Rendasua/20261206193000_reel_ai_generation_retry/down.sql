ALTER TABLE public.reels
  DROP COLUMN IF EXISTS generation_retry_count,
  DROP COLUMN IF EXISTS processing_error_category;

DROP TABLE IF EXISTS public.reel_mux_cleanup;

DROP INDEX IF EXISTS public.idx_reels_video_provider_active;
DROP INDEX IF EXISTS public.idx_reels_mux_source_asset_id;
DROP INDEX IF EXISTS public.idx_reels_mux_upload_id;
DROP INDEX IF EXISTS public.idx_reels_mux_asset_id;

ALTER TABLE public.reels
  DROP CONSTRAINT IF EXISTS reels_video_provider_check,
  DROP COLUMN IF EXISTS video_provider,
  DROP COLUMN IF EXISTS mux_source_asset_id,
  DROP COLUMN IF EXISTS mux_upload_id,
  DROP COLUMN IF EXISTS mux_playback_id,
  DROP COLUMN IF EXISTS mux_asset_id;

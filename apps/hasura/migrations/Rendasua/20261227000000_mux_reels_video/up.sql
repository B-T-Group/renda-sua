-- Mux Video integration for reels: asset/playback metadata + retryable Mux asset cleanup queue.

ALTER TABLE public.reels
  ADD COLUMN IF NOT EXISTS mux_asset_id text NULL,
  ADD COLUMN IF NOT EXISTS mux_playback_id text NULL,
  ADD COLUMN IF NOT EXISTS mux_upload_id text NULL,
  ADD COLUMN IF NOT EXISTS mux_source_asset_id text NULL,
  ADD COLUMN IF NOT EXISTS video_provider text NOT NULL DEFAULT 'cloudfront';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'reels_video_provider_check'
  ) THEN
    ALTER TABLE public.reels
      ADD CONSTRAINT reels_video_provider_check
      CHECK (video_provider IN ('cloudfront', 'mux'));
  END IF;
END $$;

COMMENT ON COLUMN public.reels.mux_asset_id IS
  'Active Mux Video asset ID for this reel.';
COMMENT ON COLUMN public.reels.mux_playback_id IS
  'Public Mux playback ID used to build 720p HLS stream and smart-cropped thumbnail URLs.';
COMMENT ON COLUMN public.reels.mux_upload_id IS
  'Optional Mux Direct Upload ID when tracking direct ingest.';
COMMENT ON COLUMN public.reels.mux_source_asset_id IS
  'Temporary source Mux asset ID for merchant uploads > 30s awaiting 30s auto-trim clip.';
COMMENT ON COLUMN public.reels.video_provider IS
  'Active video delivery provider for this reel: cloudfront (legacy MP4) or mux (adaptive HLS).';

CREATE INDEX IF NOT EXISTS idx_reels_mux_asset_id
  ON public.reels (mux_asset_id)
  WHERE mux_asset_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_reels_mux_upload_id
  ON public.reels (mux_upload_id)
  WHERE mux_upload_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_reels_mux_source_asset_id
  ON public.reels (mux_source_asset_id)
  WHERE mux_source_asset_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_reels_video_provider_active
  ON public.reels (video_provider)
  WHERE deleted_at IS NULL AND is_active = true;

CREATE TABLE IF NOT EXISTS public.reel_mux_cleanup (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reel_id uuid NULL REFERENCES public.reels(id) ON DELETE SET NULL,
  mux_asset_id text NOT NULL,
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  attempts integer NOT NULL DEFAULT 0,
  max_attempts integer NOT NULL DEFAULT 8,
  last_error text NULL,
  next_retry_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT reel_mux_cleanup_status_check
    CHECK (status IN ('pending', 'completed', 'failed'))
);

COMMENT ON TABLE public.reel_mux_cleanup IS
  'Retryable queue for deleting orphaned, replaced, trimmed-source, or deleted Mux Video assets. Backend/admin only.';

CREATE UNIQUE INDEX IF NOT EXISTS idx_reel_mux_cleanup_pending_asset_unique
  ON public.reel_mux_cleanup (mux_asset_id)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_reel_mux_cleanup_status_next_retry
  ON public.reel_mux_cleanup (status, next_retry_at)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_reel_mux_cleanup_reel_id
  ON public.reel_mux_cleanup (reel_id)
  WHERE reel_id IS NOT NULL;

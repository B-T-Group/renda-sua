-- Durable URL import analysis sessions. Backend/admin only.
-- Stores extracted product metadata and image URLs, never raw pages or image bytes.
CREATE TABLE IF NOT EXISTS public.url_import_sessions (
  id uuid PRIMARY KEY,
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  payload jsonb NOT NULL,
  create_status text NOT NULL DEFAULT 'idle',
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  CONSTRAINT url_import_sessions_payload_chk CHECK (
    jsonb_typeof(payload) = 'object'
    AND octet_length(payload::text) <= 2097152
  ),
  CONSTRAINT url_import_sessions_create_status_chk CHECK (
    create_status IN ('idle', 'creating', 'completed', 'partial', 'failed')
  )
);

COMMENT ON TABLE public.url_import_sessions IS
  'Temporary URL import analysis sessions, retained for 24 hours. Backend/admin only.';

CREATE INDEX IF NOT EXISTS idx_url_import_sessions_expires_at
  ON public.url_import_sessions (expires_at);

CREATE INDEX IF NOT EXISTS idx_url_import_sessions_business_id
  ON public.url_import_sessions (business_id);

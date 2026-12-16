-- Provider diagnostics for failed AI cleanup results (HTTP status, OpenAI error code/type,
-- short message, model). Never holds secrets or request bodies. Admin/backend only.
ALTER TABLE public.ai_image_cleanup_results
  ADD COLUMN IF NOT EXISTS error_details jsonb;

COMMENT ON COLUMN public.ai_image_cleanup_results.error_details IS
  'Redacted provider failure detail: {kind,status,code,type,message,model}';

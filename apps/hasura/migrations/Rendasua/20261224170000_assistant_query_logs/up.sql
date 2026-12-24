-- AI assistant query logs: what users ask the assistant (app + WhatsApp) and how it replied,
-- for product analysis. Written only by the backend (admin secret). No role has permissions.

CREATE TABLE IF NOT EXISTS public.assistant_query_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id text NULL,
  turn_index integer NOT NULL DEFAULT 1,
  channel text NOT NULL,
  user_id uuid NULL REFERENCES public.users(id) ON DELETE SET NULL,
  persona text NULL,
  locale text NULL,
  country_code text NULL,
  user_message text NOT NULL,
  assistant_reply text NULL,
  intent text NOT NULL,
  tools_used jsonb NOT NULL DEFAULT '[]'::jsonb,
  cards_count integer NOT NULL DEFAULT 0,
  handoff boolean NOT NULL DEFAULT false,
  had_error boolean NOT NULL DEFAULT false,
  latency_ms integer NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT assistant_query_logs_channel_chk CHECK (channel IN ('app', 'whatsapp'))
);

COMMENT ON TABLE public.assistant_query_logs IS
  'One row per AI assistant turn (app and WhatsApp): latest user message, assistant reply, classified intent, tools, latency. Card numbers and bearer tokens are redacted by the backend before insert. Admin/backend only.';
COMMENT ON COLUMN public.assistant_query_logs.thread_id IS
  'Client-generated thread id (app only) so turns of one conversation can be grouped. NULL on WhatsApp.';
COMMENT ON COLUMN public.assistant_query_logs.turn_index IS
  'Number of user messages in the conversation history sent with this turn.';
COMMENT ON COLUMN public.assistant_query_logs.user_id IS
  'Signed-in user, NULL for guests. Set to NULL if the user is deleted.';
COMMENT ON COLUMN public.assistant_query_logs.had_error IS
  'True when the assistant failed and returned its technical fallback (or WhatsApp stayed silent after a failure).';

CREATE INDEX IF NOT EXISTS idx_assistant_query_logs_created_at
  ON public.assistant_query_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_assistant_query_logs_intent_created_at
  ON public.assistant_query_logs (intent, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_assistant_query_logs_channel_created_at
  ON public.assistant_query_logs (channel, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_assistant_query_logs_country_created_at
  ON public.assistant_query_logs (country_code, created_at DESC) WHERE country_code IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_assistant_query_logs_thread_id
  ON public.assistant_query_logs (thread_id) WHERE thread_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_assistant_query_logs_user_id
  ON public.assistant_query_logs (user_id) WHERE user_id IS NOT NULL;

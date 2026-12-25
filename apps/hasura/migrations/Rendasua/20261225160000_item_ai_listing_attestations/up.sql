-- Unified AI listing + review attestation for pre-publish draft suggestions and fast-path approval.
CREATE TABLE IF NOT EXISTS public.item_ai_listing_attestations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id uuid NOT NULL REFERENCES public.items(id) ON DELETE CASCADE,
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  fingerprint text NOT NULL,
  verdict text NOT NULL CHECK (verdict IN ('approve', 'propose', 'reject')),
  reason text,
  alignment_score numeric(4, 3),
  rubric jsonb NOT NULL DEFAULT '{}'::jsonb,
  issues jsonb NOT NULL DEFAULT '[]'::jsonb,
  suggestions jsonb NOT NULL DEFAULT '{}'::jsonb,
  suggestion_decisions jsonb NOT NULL DEFAULT '{}'::jsonb,
  confidence jsonb NOT NULL DEFAULT '{}'::jsonb,
  vetted_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  prompt_version text NOT NULL,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT item_ai_listing_attestations_item_id_key UNIQUE (item_id)
);

CREATE INDEX IF NOT EXISTS idx_item_ai_listing_attestations_business_id
  ON public.item_ai_listing_attestations (business_id);

CREATE INDEX IF NOT EXISTS idx_item_ai_listing_attestations_expires_unused
  ON public.item_ai_listing_attestations (expires_at)
  WHERE used_at IS NULL;

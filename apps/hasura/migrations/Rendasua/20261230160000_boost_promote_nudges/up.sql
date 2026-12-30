-- Promote nudge push (Samuel, 2026-12-30): at most 2 nudges per business in any rolling
-- 365 days, at least 90 days apart, never twice on the same UTC day. The ledger is the
-- source of truth for the caps, and the claim function enforces them atomically in the DB.

CREATE TABLE IF NOT EXISTS public.boost_promote_nudge_sends (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses (id) ON DELETE CASCADE,
  user_id uuid NULL REFERENCES public.users (id) ON DELETE SET NULL,
  sent_on date NOT NULL,
  idempotency_key text NOT NULL,
  country_code text NULL,
  language text NULL,
  sent_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT boost_promote_nudge_sends_idempotency_key_key UNIQUE (idempotency_key),
  CONSTRAINT boost_promote_nudge_sends_business_day_key UNIQUE (business_id, sent_on)
);

CREATE INDEX IF NOT EXISTS boost_promote_nudge_sends_business_sent_idx
  ON public.boost_promote_nudge_sends (business_id, sent_at DESC);

COMMENT ON TABLE public.boost_promote_nudge_sends IS
  'Ledger of promote (boost) nudge notifications per business. Written only by claim_boost_promote_nudge.';

-- Atomically checks the caps and records one nudge. Returns the new ledger id, or NULL when
-- the nudge is not allowed (already claimed for this key/day, 2 in the last 365 days, or the
-- previous nudge is less than p_min_gap_days old). A per-business advisory lock serializes
-- concurrent runs and instances.
CREATE OR REPLACE FUNCTION public.claim_boost_promote_nudge(
  p_business_id uuid,
  p_user_id uuid,
  p_idempotency_key text,
  p_sent_on date,
  p_country_code text DEFAULT NULL,
  p_language text DEFAULT NULL,
  p_max_per_window integer DEFAULT 2,
  p_window_days integer DEFAULT 365,
  p_min_gap_days integer DEFAULT 90,
  p_now timestamptz DEFAULT now()
)
RETURNS SETOF public.boost_promote_nudge_sends
LANGUAGE plpgsql
VOLATILE
AS $$
DECLARE
  v_last timestamptz;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('boost_promote_nudge:' || p_business_id::text));

  IF EXISTS (
    SELECT 1 FROM public.boost_promote_nudge_sends s
    WHERE s.idempotency_key = p_idempotency_key
       OR (s.business_id = p_business_id AND s.sent_on = p_sent_on)
  ) THEN
    RETURN;
  END IF;

  SELECT max(s.sent_at) INTO v_last
  FROM public.boost_promote_nudge_sends s
  WHERE s.business_id = p_business_id;

  IF (SELECT count(*) FROM public.boost_promote_nudge_sends s
      WHERE s.business_id = p_business_id
        AND s.sent_at > p_now - make_interval(days => p_window_days)) >= p_max_per_window THEN
    RETURN;
  END IF;

  IF v_last IS NOT NULL AND v_last > p_now - make_interval(days => p_min_gap_days) THEN
    RETURN;
  END IF;

  RETURN QUERY
  INSERT INTO public.boost_promote_nudge_sends
    (business_id, user_id, sent_on, idempotency_key, country_code, language, sent_at)
  VALUES
    (p_business_id, p_user_id, p_sent_on, p_idempotency_key, p_country_code, p_language, p_now)
  ON CONFLICT DO NOTHING
  RETURNING *;
END;
$$;

COMMENT ON FUNCTION public.claim_boost_promote_nudge IS
  'Claims one promote nudge for a business if the caps allow it (2 per rolling 365 days, 90 days apart, once per UTC day). Returns the ledger row or nothing.';

-- Read-only candidate view: one row per business with an owner, with the inputs of the shared
-- boost eligibility rule (active item count, owner/location country, latest sale), skip flags
-- (live boost, tips opt-out, owner account) and push reachability. Queried by admin only.
CREATE OR REPLACE VIEW public.boost_promote_nudge_candidates AS
SELECT
  b.id AS business_id,
  b.user_id,
  u.preferred_language,
  u.timezone AS user_timezone,
  u.country AS owner_country,
  loc.country AS location_country,
  b.tips_reminders_enabled,
  b.lifecycle_status::text AS lifecycle_status,
  u.account_status::text AS account_status,
  u.deleted_at AS user_deleted_at,
  COALESCE(it.cnt, 0)::integer AS active_item_count,
  sale.created_at AS last_sale_at,
  EXISTS (
    SELECT 1 FROM public.business_boosts bb
    WHERE bb.business_id = b.id
      AND bb.status IN ('paid', 'in_review', 'submitted', 'in_meta_review', 'active', 'paused')
  ) AS has_live_boost,
  COALESCE(pref.push_enabled, true) AS push_enabled,
  (
    EXISTS (SELECT 1 FROM public.mobile_push_tokens t WHERE t.user_id = b.user_id)
    OR EXISTS (SELECT 1 FROM public.push_subscriptions ps WHERE ps.user_id = b.user_id)
  ) AS has_push_token
FROM public.businesses b
JOIN public.users u ON u.id = b.user_id
LEFT JOIN LATERAL (
  SELECT a.country
  FROM public.business_locations bl
  JOIN public.addresses a ON a.id = bl.address_id
  WHERE bl.business_id = b.id AND bl.is_active = true
  ORDER BY bl.is_primary DESC
  LIMIT 1
) loc ON true
LEFT JOIN LATERAL (
  SELECT count(*) AS cnt
  FROM public.items i
  WHERE i.business_id = b.id AND i.status = 'active'
) it ON true
LEFT JOIN LATERAL (
  SELECT o.created_at
  FROM public.orders o
  WHERE o.business_id = b.id
    AND o.current_status NOT IN ('pending_payment', 'cancelled', 'failed', 'refunded', 'refund_approved_full')
  ORDER BY o.created_at DESC
  LIMIT 1
) sale ON true
LEFT JOIN public.user_notification_preferences pref ON pref.user_id = b.user_id;

COMMENT ON VIEW public.boost_promote_nudge_candidates IS
  'Inputs for the daily promote nudge job. Backend/admin only.';

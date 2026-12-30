DROP VIEW IF EXISTS public.boost_promote_nudge_candidates;
DROP FUNCTION IF EXISTS public.claim_boost_promote_nudge(uuid, uuid, text, date, text, text, integer, integer, integer, timestamptz);
DROP TABLE IF EXISTS public.boost_promote_nudge_sends;

-- Version photo scores so the backfill rescores images measured by an older scorer.
-- The previous score stays in use until the new one is recorded. Callers that send no version are 1.
SET LOCAL lock_timeout = '5s';
ALTER TABLE public.catalog_photo_scores ADD COLUMN IF NOT EXISTS scorer_version smallint NOT NULL DEFAULT 1;

CREATE OR REPLACE FUNCTION public.catalog_photo_queue(p_args jsonb)
RETURNS SETOF public.catalog_rpc_result LANGUAGE plpgsql AS $$
DECLARE
  v_op text := p_args ->> 'op';
  v_limit int := GREATEST(1, LEAST(COALESCE((p_args ->> 'limit')::int, 20), 500));
  v_out jsonb;
  v_n int;
  v_ver smallint := COALESCE((p_args ->> 'version')::smallint, 1);
  out_row public.catalog_rpc_result;
BEGIN
  IF v_op = 'claim' THEN
    UPDATE public.catalog_photo_scores SET status = 'failed', due_at = NULL, checked_at = now()
    WHERE due_at <= now() AND attempts >= 3;
    WITH due AS (
      SELECT image_id FROM public.catalog_photo_scores WHERE due_at <= now()
      ORDER BY due_at LIMIT v_limit FOR UPDATE SKIP LOCKED),
    leased AS (
      UPDATE public.catalog_photo_scores ps SET due_at = now() + interval '5 minutes', attempts = attempts + 1
      FROM due WHERE ps.image_id = due.image_id RETURNING ps.image_id, ps.image_url)
    SELECT COALESCE(jsonb_agg(jsonb_build_object('id', image_id, 'url', image_url)), '[]') INTO v_out FROM leased;
    out_row.result := jsonb_build_object('rows', v_out);
  ELSIF v_op = 'backfill' THEN
    SELECT COALESCE(jsonb_agg(jsonb_build_object('id', t.id, 'url', t.image_url) ORDER BY t.id), '[]') INTO v_out
    FROM (SELECT im.id, im.image_url FROM public.item_images im
          LEFT JOIN public.catalog_photo_scores ps ON ps.image_id = im.id
          WHERE im.id > COALESCE((p_args ->> 'after')::uuid, '00000000-0000-0000-0000-000000000000')
            AND im.item_id IS NOT NULL
            AND EXISTS (
              SELECT 1 FROM public.items i
              JOIN public.business_inventory bi ON bi.item_id = i.id
              JOIN public.business_locations l ON l.id = bi.business_location_id
              JOIN public.businesses b ON b.id = l.business_id
              WHERE i.id = im.item_id AND i.is_active = true AND i.status::text = 'active'
                AND bi.is_active = true AND l.is_active = true
                AND (l.accepting_orders OR l.paused_until <= now()) AND (b.accepting_orders OR b.paused_until <= now()))
            AND (ps.image_id IS NULL OR ps.image_url <> im.image_url
                 OR (ps.status = 'scored' AND ps.scorer_version < v_ver)
                 OR (ps.status = 'failed' AND COALESCE((p_args ->> 'retry_failed')::boolean, false)))
          ORDER BY im.id LIMIT v_limit) t;
    out_row.result := jsonb_build_object('rows', v_out);
  ELSIF v_op = 'record' THEN
    INSERT INTO public.catalog_photo_scores AS ps (image_id, image_url, score, status, attempts, due_at, checked_at, scorer_version)
    SELECT im.id, im.image_url,
           CASE WHEN r.status = 'scored' THEN r.score END,
           r.status,
           1, NULL, now(), v_ver
    FROM jsonb_to_recordset(p_args -> 'rows') AS r(id uuid, url text, status text, score smallint)
    JOIN public.item_images im ON im.id = r.id AND im.image_url = r.url
    WHERE r.status IN ('scored', 'skipped', 'failed')
    ORDER BY im.id
    ON CONFLICT (image_id) DO UPDATE SET
      image_url = EXCLUDED.image_url, score = EXCLUDED.score, checked_at = now(), scorer_version = EXCLUDED.scorer_version,
      status = CASE WHEN EXCLUDED.status = 'failed' AND ps.status = 'pending' AND ps.attempts < 3 THEN 'pending' ELSE EXCLUDED.status END,
      due_at = CASE WHEN EXCLUDED.status = 'failed' AND ps.status = 'pending' AND ps.attempts < 3 THEN now() + interval '10 minutes' END
    WHERE ps.status <> 'scored' OR ps.image_url <> EXCLUDED.image_url
       -- Rescoring replaces a score only with one from a newer scorer.
       OR (EXCLUDED.status = 'scored' AND ps.scorer_version < EXCLUDED.scorer_version);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    out_row.result := jsonb_build_object('recorded', v_n);
  ELSE
    RAISE EXCEPTION 'catalog_photo_queue: bad op';
  END IF;
  RETURN NEXT out_row;
END;
$$;

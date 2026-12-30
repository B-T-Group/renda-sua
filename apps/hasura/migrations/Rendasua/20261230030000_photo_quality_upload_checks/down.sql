-- Restore the scorer-version queue and the technical-only photo score.
SET LOCAL lock_timeout = '5s';
CREATE OR REPLACE FUNCTION public.catalog_item_photo_quality(p_item uuid) RETURNS smallint LANGUAGE sql STABLE AS $$
  SELECT ps.score FROM (
    SELECT im.id, im.image_url FROM public.item_images im WHERE im.item_id = p_item
    ORDER BY (im.image_type::text = 'main') DESC NULLS LAST, COALESCE(im.display_order, 0), im.id LIMIT 1) p
  LEFT JOIN public.catalog_photo_scores ps ON ps.image_id = p.id AND ps.image_url = p.image_url
$$;
CREATE OR REPLACE FUNCTION public.catalog_photo_enqueue() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.catalog_photo_scores (image_id, image_url, due_at)
    SELECT id, image_url, now() FROM new_rows ON CONFLICT (image_id) DO NOTHING;
    INSERT INTO public.catalog_dirty (kind, ref)
    SELECT DISTINCT 'item', item_id::text FROM new_rows n WHERE item_id IS NOT NULL
      AND EXISTS (SELECT 1 FROM public.catalog_listings c WHERE c.item_id = n.item_id);
  ELSIF TG_OP = 'DELETE' THEN
    INSERT INTO public.catalog_dirty (kind, ref)
    SELECT DISTINCT 'item', item_id::text FROM old_rows o WHERE item_id IS NOT NULL
      AND EXISTS (SELECT 1 FROM public.catalog_listings c WHERE c.item_id = o.item_id AND c.photo_quality IS NOT NULL);
  ELSE
    INSERT INTO public.catalog_photo_scores (image_id, image_url, due_at)
    SELECT n.id, n.image_url, now() FROM new_rows n JOIN old_rows o USING (id) WHERE n.image_url IS DISTINCT FROM o.image_url
    ON CONFLICT (image_id) DO UPDATE SET image_url = EXCLUDED.image_url, score = NULL, status = 'pending',
      attempts = 0, due_at = now(), checked_at = now();
    INSERT INTO public.catalog_dirty (kind, ref)
    SELECT DISTINCT 'item', x.r::text FROM (
      SELECT unnest(ARRAY[n.item_id, o.item_id]) AS r FROM new_rows n JOIN old_rows o USING (id)
      WHERE ROW(n.item_id, n.image_url, n.image_type, n.display_order) IS DISTINCT FROM ROW(o.item_id, o.image_url, o.image_type, o.display_order)) x
    WHERE x.r IS NOT NULL;
  END IF;
  RETURN NULL;
END;
$$;
CREATE OR REPLACE FUNCTION public.catalog_dirty_photo_scores() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.catalog_dirty (kind, ref)
    SELECT DISTINCT 'item', im.item_id::text FROM new_rows n JOIN public.item_images im ON im.id = n.image_id
    WHERE n.score IS NOT NULL AND im.item_id IS NOT NULL;
  ELSE
    INSERT INTO public.catalog_dirty (kind, ref)
    SELECT DISTINCT 'item', im.item_id::text FROM new_rows n JOIN old_rows o USING (image_id)
    JOIN public.item_images im ON im.id = n.image_id
    WHERE im.item_id IS NOT NULL AND (n.score IS DISTINCT FROM o.score OR (n.score IS NOT NULL AND n.image_url <> o.image_url));
  END IF;
  RETURN NULL;
END;
$$;
CREATE OR REPLACE FUNCTION public.catalog_photo_scores_map(p_args jsonb)
RETURNS SETOF public.catalog_rpc_result LANGUAGE sql STABLE AS $$
  SELECT jsonb_build_object('scores', COALESCE(jsonb_object_agg(x.item_id, x.q), '{}'))
  FROM (
    SELECT d.item_id, public.catalog_item_photo_quality(d.item_id) AS q
    FROM (SELECT DISTINCT im.item_id FROM public.catalog_photo_scores ps
          JOIN public.item_images im ON im.id = ps.image_id
          WHERE ps.score < 90 AND im.item_id IS NOT NULL) d) x
  WHERE x.q < 90
$$;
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
-- Recompute listings whose score came from an AI verdict.
INSERT INTO public.catalog_dirty (kind, ref)
SELECT DISTINCT 'item', im.item_id::text FROM public.catalog_photo_scores ps JOIN public.item_images im ON im.id = ps.image_id
WHERE ps.ai_content_score IS NOT NULL AND im.item_id IS NOT NULL;
DROP FUNCTION IF EXISTS public.catalog_photo_combined(integer, integer);
ALTER TABLE public.catalog_photo_scores DROP COLUMN IF EXISTS blur_variance, DROP COLUMN IF EXISTS brightness, DROP COLUMN IF EXISTS width, DROP COLUMN IF EXISTS height, DROP COLUMN IF EXISTS washed_out, DROP COLUMN IF EXISTS ai_content_score, DROP COLUMN IF EXISTS ai_issues, DROP COLUMN IF EXISTS ai_image_url, DROP COLUMN IF EXISTS ai_checked_at, DROP COLUMN IF EXISTS converted_from_url;

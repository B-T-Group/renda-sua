-- Upload-time photo quality checks (approved 2026-12-29, 7:20 PM ET).
-- 1. Store the measurements behind each technical score, plus a washed-out flag (warning only).
-- 2. Store the AI content verdict per image (from the existing listing moderation calls) and fold it
--    into the photo score used by Recommended: the lower of the technical score and the AI score.
--    A missing AI verdict is neutral. Washed-out never affects ranking.
-- 3. Scorer version 3 applies EXIF rotation. Previously failed rows (mostly HEIC) are retried on demand
--    with the requeue_failed op, so the worker converts them to JPEG.
SET LOCAL lock_timeout = '5s';

ALTER TABLE public.catalog_photo_scores
  ADD COLUMN IF NOT EXISTS blur_variance real,
  ADD COLUMN IF NOT EXISTS brightness real,
  ADD COLUMN IF NOT EXISTS width integer,
  ADD COLUMN IF NOT EXISTS height integer,
  ADD COLUMN IF NOT EXISTS washed_out boolean,
  ADD COLUMN IF NOT EXISTS ai_content_score smallint CHECK (ai_content_score BETWEEN 0 AND 100),
  ADD COLUMN IF NOT EXISTS ai_issues jsonb,
  ADD COLUMN IF NOT EXISTS ai_image_url text,
  ADD COLUMN IF NOT EXISTS ai_checked_at timestamptz,
  ADD COLUMN IF NOT EXISTS converted_from_url text;

-- Combined photo score: the lower of the technical and AI scores, ignoring a missing one.
CREATE OR REPLACE FUNCTION public.catalog_photo_combined(p_tech integer, p_ai integer) RETURNS integer LANGUAGE sql IMMUTABLE AS $$
  SELECT LEAST(p_tech, p_ai)
$$;

CREATE OR REPLACE FUNCTION public.catalog_item_photo_quality(p_item uuid) RETURNS smallint LANGUAGE sql STABLE AS $$
  SELECT public.catalog_photo_combined(
           CASE WHEN ps.status = 'scored' THEN ps.score END,
           CASE WHEN ps.ai_image_url = p.image_url THEN ps.ai_content_score END)::smallint
  FROM (
    SELECT im.id, im.image_url FROM public.item_images im WHERE im.item_id = p_item
    ORDER BY (im.image_type::text = 'main') DESC NULLS LAST, COALESCE(im.display_order, 0), im.id LIMIT 1) p
  LEFT JOIN public.catalog_photo_scores ps ON ps.image_id = p.id AND ps.image_url = p.image_url
$$;

-- A replaced file drops its AI verdict along with its technical score.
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
      attempts = 0, due_at = now(), checked_at = now(),
      blur_variance = NULL, brightness = NULL, width = NULL, height = NULL, washed_out = NULL,
      ai_content_score = NULL, ai_issues = NULL, ai_image_url = NULL, ai_checked_at = NULL;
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
    WHERE (n.score IS NOT NULL OR n.ai_content_score IS NOT NULL) AND im.item_id IS NOT NULL;
  ELSE
    INSERT INTO public.catalog_dirty (kind, ref)
    SELECT DISTINCT 'item', im.item_id::text FROM new_rows n JOIN old_rows o USING (image_id)
    JOIN public.item_images im ON im.id = n.image_id
    WHERE im.item_id IS NOT NULL AND (n.score IS DISTINCT FROM o.score OR (n.score IS NOT NULL AND n.image_url <> o.image_url)
      OR n.ai_content_score IS DISTINCT FROM o.ai_content_score
      OR (n.ai_content_score IS NOT NULL AND n.ai_image_url IS DISTINCT FROM o.ai_image_url));
  END IF;
  RETURN NULL;
END;
$$;

-- Item -> score for the in-memory ranking. Only scores below 90 differ from neutral.
CREATE OR REPLACE FUNCTION public.catalog_photo_scores_map(p_args jsonb)
RETURNS SETOF public.catalog_rpc_result LANGUAGE sql STABLE AS $$
  SELECT jsonb_build_object('scores', COALESCE(jsonb_object_agg(x.item_id, x.q), '{}'))
  FROM (
    SELECT d.item_id, public.catalog_item_photo_quality(d.item_id) AS q
    FROM (SELECT DISTINCT im.item_id FROM public.catalog_photo_scores ps
          JOIN public.item_images im ON im.id = ps.image_id
          WHERE (ps.score < 90 OR (ps.ai_content_score < 90 AND ps.ai_image_url = ps.image_url)) AND im.item_id IS NOT NULL) d) x
  WHERE x.q < 90
$$;

-- Worker and backfill operations, as before, plus measurements on record.
--   record {rows: [{id, url, status, score, blur_variance, brightness, width, height, washed_out, converted_from}]}
--   ai_record {rows: [{id, url, score, issues}]}: store AI content verdicts for the file that was judged.
--   seller_view {item_id}: per-image status, score and issues for the seller, main photo first.
--   requeue_failed {limit, dry_run}: hand failed rows back to the worker.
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
    INSERT INTO public.catalog_photo_scores AS ps (image_id, image_url, score, status, attempts, due_at, checked_at, scorer_version,
        blur_variance, brightness, width, height, washed_out, converted_from_url)
    SELECT im.id, im.image_url,
           CASE WHEN r.status = 'scored' THEN r.score END,
           r.status,
           1, NULL, now(), v_ver,
           CASE WHEN r.status = 'scored' THEN r.blur_variance END,
           CASE WHEN r.status = 'scored' THEN r.brightness END,
           CASE WHEN r.status = 'scored' THEN r.width END,
           CASE WHEN r.status = 'scored' THEN r.height END,
           CASE WHEN r.status = 'scored' THEN r.washed_out END,
           r.converted_from
    FROM jsonb_to_recordset(p_args -> 'rows') AS r(id uuid, url text, status text, score smallint,
        blur_variance real, brightness real, width integer, height integer, washed_out boolean, converted_from text)
    JOIN public.item_images im ON im.id = r.id AND im.image_url = r.url
    WHERE r.status IN ('scored', 'skipped', 'failed')
    ORDER BY im.id
    ON CONFLICT (image_id) DO UPDATE SET
      image_url = EXCLUDED.image_url, score = EXCLUDED.score, checked_at = now(), scorer_version = EXCLUDED.scorer_version,
      blur_variance = EXCLUDED.blur_variance, brightness = EXCLUDED.brightness, width = EXCLUDED.width,
      height = EXCLUDED.height, washed_out = EXCLUDED.washed_out,
      converted_from_url = COALESCE(EXCLUDED.converted_from_url, ps.converted_from_url),
      status = CASE WHEN EXCLUDED.status = 'failed' AND ps.status = 'pending' AND ps.attempts < 3 THEN 'pending' ELSE EXCLUDED.status END,
      due_at = CASE WHEN EXCLUDED.status = 'failed' AND ps.status = 'pending' AND ps.attempts < 3 THEN now() + interval '10 minutes' END
    WHERE ps.status <> 'scored' OR ps.image_url <> EXCLUDED.image_url
       OR (EXCLUDED.status = 'scored' AND ps.scorer_version < EXCLUDED.scorer_version);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    out_row.result := jsonb_build_object('recorded', v_n);
  ELSIF v_op = 'ai_record' THEN
    INSERT INTO public.catalog_photo_scores AS ps (image_id, image_url, status, due_at, ai_content_score, ai_issues, ai_image_url, ai_checked_at)
    SELECT DISTINCT ON (im.id) im.id, im.image_url, 'pending', now(), r.score, r.issues, im.image_url, now()
    FROM jsonb_to_recordset(p_args -> 'rows') AS r(id uuid, url text, score smallint, issues jsonb)
    JOIN public.item_images im ON im.id = r.id AND im.image_url = r.url
    WHERE r.score BETWEEN 0 AND 100
    ORDER BY im.id
    ON CONFLICT (image_id) DO UPDATE SET
      ai_content_score = EXCLUDED.ai_content_score, ai_issues = EXCLUDED.ai_issues,
      ai_image_url = EXCLUDED.ai_image_url, ai_checked_at = now()
    WHERE ps.image_url = EXCLUDED.image_url;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    out_row.result := jsonb_build_object('recorded', v_n);
  ELSIF v_op = 'seller_view' THEN
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', t.id, 'url', t.image_url, 'status', t.status, 'score', t.score,
        'blur_variance', t.blur_variance, 'brightness', t.brightness, 'width', t.width, 'height', t.height,
        'washed_out', t.washed_out,
        'ai_content_score', CASE WHEN t.ai_image_url = t.image_url THEN t.ai_content_score END,
        'ai_issues', CASE WHEN t.ai_image_url = t.image_url THEN t.ai_issues END) ORDER BY t.ord), '[]') INTO v_out
    FROM (
      SELECT im.id, im.image_url, ps.status, ps.score, ps.blur_variance, ps.brightness, ps.width, ps.height,
             ps.washed_out, ps.ai_content_score, ps.ai_issues, ps.ai_image_url,
             row_number() OVER (ORDER BY (im.image_type::text = 'main') DESC NULLS LAST, COALESCE(im.display_order, 0), im.id) AS ord
      FROM public.item_images im
      LEFT JOIN public.catalog_photo_scores ps ON ps.image_id = im.id AND ps.image_url = im.image_url
      WHERE im.item_id = (p_args ->> 'item_id')::uuid
      ORDER BY ord LIMIT 20) t;
    out_row.result := jsonb_build_object('rows', v_out);
  ELSIF v_op = 'requeue_failed' THEN
    IF COALESCE((p_args ->> 'dry_run')::boolean, false) THEN
      SELECT count(*) INTO v_n FROM (SELECT 1 FROM public.catalog_photo_scores WHERE status = 'failed' LIMIT v_limit) f;
    ELSE
      UPDATE public.catalog_photo_scores SET status = 'pending', attempts = 0, due_at = now()
      WHERE image_id IN (SELECT image_id FROM public.catalog_photo_scores WHERE status = 'failed' ORDER BY image_id LIMIT v_limit);
      GET DIAGNOSTICS v_n = ROW_COUNT;
    END IF;
    out_row.result := jsonb_build_object('requeued', v_n);
  ELSE
    RAISE EXCEPTION 'catalog_photo_queue: bad op';
  END IF;
  RETURN NEXT out_row;
END;
$$;

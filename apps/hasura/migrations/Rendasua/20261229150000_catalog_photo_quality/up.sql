-- Photo quality in the Recommended score (approved 2026-12-29): photo up to 8, views 28 -> 24,
-- freshness 12 -> 8. Scores live beside item_images so they never feed AI review or cleanup,
-- which read item_images.quality_score.
SET LOCAL lock_timeout = '5s';

-- One row per measured or queued image. image_url is the file that was measured, so a replaced
-- file never keeps the old score. due_at set means the worker still owes a measurement.
CREATE TABLE IF NOT EXISTS public.catalog_photo_scores (
  image_id uuid PRIMARY KEY REFERENCES public.item_images (id) ON DELETE CASCADE,
  image_url text NOT NULL,
  score smallint CHECK (score BETWEEN 0 AND 100),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'scored', 'skipped', 'failed')),
  attempts smallint NOT NULL DEFAULT 0,
  due_at timestamptz,
  checked_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS catalog_photo_scores_due_idx ON public.catalog_photo_scores (due_at) WHERE due_at IS NOT NULL;
ALTER TABLE public.catalog_listings ADD COLUMN IF NOT EXISTS photo_quality smallint;

-- 0..1. 90+ -> 1, 70 -> 0.25, 50 and below -> 0. Unscored counts as a clean photo.
CREATE OR REPLACE FUNCTION public.catalog_photo_signal(p_q integer) RETURNS float8 LANGUAGE sql IMMUTABLE AS $$
  SELECT (CASE WHEN p_q IS NULL OR p_q >= 90 THEN 1.0
              WHEN p_q <= 50 THEN 0.0
              WHEN p_q <= 70 THEN 0.25 * (p_q - 50) / 20.0
              ELSE 0.25 + 0.75 * (p_q - 70) / 20.0 END)::float8
$$;

-- Score of the item's primary photo: the main image, else the lowest display_order.
CREATE OR REPLACE FUNCTION public.catalog_item_photo_quality(p_item uuid) RETURNS smallint LANGUAGE sql STABLE AS $$
  SELECT ps.score FROM (
    SELECT im.id, im.image_url FROM public.item_images im WHERE im.item_id = p_item
    ORDER BY (im.image_type::text = 'main') DESC NULLS LAST, COALESCE(im.display_order, 0), im.id LIMIT 1) p
  LEFT JOIN public.catalog_photo_scores ps ON ps.image_id = p.id AND ps.image_url = p.image_url
$$;

-- New and replaced images are queued for scoring. Images that predate this migration wait for
-- the manual backfill.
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
CREATE TRIGGER catalog_photo_insert AFTER INSERT ON public.item_images REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION public.catalog_photo_enqueue();
CREATE TRIGGER catalog_photo_update AFTER UPDATE ON public.item_images REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION public.catalog_photo_enqueue();
CREATE TRIGGER catalog_photo_delete AFTER DELETE ON public.item_images REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION public.catalog_photo_enqueue();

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
CREATE TRIGGER catalog_dirty_insert AFTER INSERT ON public.catalog_photo_scores REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION public.catalog_dirty_photo_scores();
CREATE TRIGGER catalog_dirty_update AFTER UPDATE ON public.catalog_photo_scores REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION public.catalog_dirty_photo_scores();

-- Item -> score for the in-memory ranking. Only scores below 90 differ from neutral.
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

-- Worker and backfill operations.
--   claim {limit}: lease due images for 5 minutes.
--   backfill {after, limit, retry_failed}: next images by id that have no result yet, limited to
--     active items with an active listing at an active, unpaused location.
--   record {rows: [{id, url, status, score}]}: store results; ignored if the file changed.
CREATE OR REPLACE FUNCTION public.catalog_photo_queue(p_args jsonb)
RETURNS SETOF public.catalog_rpc_result LANGUAGE plpgsql AS $$
DECLARE
  v_op text := p_args ->> 'op';
  v_limit int := GREATEST(1, LEAST(COALESCE((p_args ->> 'limit')::int, 20), 500));
  v_out jsonb;
  v_n int;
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
                 OR (ps.status = 'failed' AND COALESCE((p_args ->> 'retry_failed')::boolean, false)))
          ORDER BY im.id LIMIT v_limit) t;
    out_row.result := jsonb_build_object('rows', v_out);
  ELSIF v_op = 'record' THEN
    INSERT INTO public.catalog_photo_scores AS ps (image_id, image_url, score, status, attempts, due_at, checked_at)
    SELECT im.id, im.image_url,
           CASE WHEN r.status = 'scored' THEN r.score END,
           r.status,
           1, NULL, now()
    FROM jsonb_to_recordset(p_args -> 'rows') AS r(id uuid, url text, status text, score smallint)
    JOIN public.item_images im ON im.id = r.id AND im.image_url = r.url
    WHERE r.status IN ('scored', 'skipped', 'failed')
    ORDER BY im.id
    ON CONFLICT (image_id) DO UPDATE SET
      image_url = EXCLUDED.image_url, score = EXCLUDED.score, checked_at = now(),
      status = CASE WHEN EXCLUDED.status = 'failed' AND ps.status = 'pending' AND ps.attempts < 3 THEN 'pending' ELSE EXCLUDED.status END,
      due_at = CASE WHEN EXCLUDED.status = 'failed' AND ps.status = 'pending' AND ps.attempts < 3 THEN now() + interval '10 minutes' END
    WHERE ps.status <> 'scored' OR ps.image_url <> EXCLUDED.image_url;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    out_row.result := jsonb_build_object('recorded', v_n);
  ELSE
    RAISE EXCEPTION 'catalog_photo_queue: bad op';
  END IF;
  RETURN NEXT out_row;
END;
$$;

DROP FUNCTION IF EXISTS public.catalog_rank_score(integer, integer, integer, integer, boolean, float8, float8, integer, float8);
CREATE OR REPLACE FUNCTION public.catalog_rank_score(
  p_orders30 integer, p_orders90 integer, p_views30 integer, p_views90 integer,
  p_promoted boolean, p_age_days float8, p_avg float8, p_count integer, p_mult float8, p_photo integer DEFAULT NULL
) RETURNS float8 LANGUAGE sql IMMUTABLE AS $$
  SELECT (
      35.0 * (s / (s + 2.0))
    + 24.0 * LEAST(1.0, ln(1.0 + v) / ln(31.0))
    + CASE WHEN p_promoted THEN 15.0 ELSE 0.0 END
    + 8.0 * public.catalog_photo_signal(p_photo)
    + 8.0 * GREATEST(0.0, LEAST(1.0, 1.0 - p_age_days / 60.0))
    + CASE WHEN p_count > 0 AND p_avg IS NOT NULL
        THEN 10.0 * GREATEST(0.0, LEAST(1.0, ((p_count * p_avg + 20.0) / (p_count + 5.0) - 3.0) / 2.0))
        ELSE 0.0 END
  )::float8 * p_mult
  FROM (SELECT (p_orders30 + 0.5 * (p_orders90 - p_orders30))::float8 AS s,
               (p_views30 + 0.5 * (p_views90 - p_views30))::float8 AS v) x
$$;

CREATE OR REPLACE FUNCTION public.catalog_refresh_items(p_items uuid[], p_structural_only boolean DEFAULT false) RETURNS integer LANGUAGE plpgsql AS $$
DECLARE
  v_drift integer := 0;
  v_now timestamptz := now();
  v_removed integer;
  v_written integer;
BEGIN
  IF p_items IS NULL OR cardinality(p_items) = 0 THEN RETURN 0; END IF;

  PERFORM public.catalog_upsert_locations(ARRAY(
    SELECT DISTINCT business_location_id FROM public.business_inventory WHERE item_id = ANY (p_items)));

  CREATE TEMP TABLE IF NOT EXISTS catalog_tmp (LIKE public.catalog_listings) ON COMMIT DROP;
  TRUNCATE catalog_tmp;

  INSERT INTO catalog_tmp (id, item_id, location_id, business_id, country, state, lane, category_id, subcategory_id, brand_id, currency, collection_ids, buyer_price, is_multi, sellable, stock_rank, can_accept_orders, created_at, has_deal, is_promoted, next_change_at, views, views_30, views_90, orders_30, orders_90, rating_count, avg_rating, reliability_mult, rel_base, max_delivery_m, score, k_score, k_score_legacy, k_listed, k_created, k_orders30, k_orders90, k_bayes, k_rcount, refreshed_at, photo_quality)
  WITH base AS (
    SELECT bi.id, bi.item_id, bi.business_location_id AS location_id, l.business_id,
           a.country::text AS country, a.state::text AS state,
           CASE WHEN cat.name = 'Restaurant & Cooked Food' THEN 'food' ELSE 'shop' END AS lane,
           cat.id AS category_id, sub.id AS subcategory_id,
           (SELECT br.id FROM public.brands br WHERE br.id = i.brand_id) AS brand_id,
           i.currency,
           ARRAY(SELECT ic.collection_id FROM public.item_collections ic WHERE ic.item_id = i.id ORDER BY 1) AS collection_ids,
           bi.buyer_price,
           (bi.quantity - bi.reserved_quantity) > 0 AS in_stock,
           (bi.quantity - bi.reserved_quantity) > 0 OR EXISTS (
             SELECT 1 FROM public.business_inventory sv
             JOIN public.item_variants iv ON iv.id = sv.item_variant_id
             WHERE sv.business_location_id = bi.business_location_id AND sv.item_id = bi.item_id
               AND sv.item_variant_id IS NOT NULL AND sv.is_active = true
               AND iv.is_active IS DISTINCT FROM false
               AND (sv.quantity - COALESCE(sv.reserved_quantity, 0)) >= iv.quantity) AS sellable,
           COALESCE(b.can_accept_orders, false) AS can_accept_orders,
           bi.created_at,
           d.has_deal, d.next_at AS deal_next,
           p.active AS is_promoted,
           CASE WHEN p.active THEN CASE WHEN bi.promotion -> 'sponsored' = 'true'::jsonb THEN 1000 ELSE 800 END ELSE 0 END AS promo_rel,
           CASE WHEN p.s > v_now THEN p.s WHEN p.e >= v_now THEN p.e + interval '1 millisecond' END AS promo_next,
           vw.views, vw.views_30, vw.views_90, ph.score AS photo_quality,
           COALESCE(sa.d30, 0) AS orders_30, COALESCE(sa.d90, 0) AS orders_90,
           COALESCE(r.total_ratings, 0) AS rating_count, r.average_rating AS avg_rating,
           CASE WHEN b.reliability_tier IN ('demote', 'restrict', 'suspend') THEN 0.5::float8 ELSE 1.0::float8 END AS reliability_mult,
           CASE WHEN b.reliability_tier = 'restrict' AND COALESCE(i.max_delivery_distance, 0) > 0
                THEN i.max_delivery_distance * 500.0 END::float8 AS max_delivery_m,
           (extract(epoch FROM v_now - bi.created_at) / 86400.0)::float8 AS age_days
    FROM public.business_inventory bi
    JOIN public.items i ON i.id = bi.item_id
    JOIN public.business_locations l ON l.id = bi.business_location_id
    JOIN public.businesses b ON b.id = l.business_id
    JOIN public.addresses a ON a.id = l.address_id
    JOIN public.item_sub_categories sub ON sub.id = i.item_sub_category_id
    JOIN public.item_categories cat ON cat.id = sub.item_category_id
    LEFT JOIN public.rating_aggregates r ON r.entity_type = 'item' AND r.entity_id = i.id
    LEFT JOIN public.catalog_item_sales sa ON sa.item_id = i.id AND sa.country = a.country
    LEFT JOIN LATERAL (SELECT public.catalog_item_photo_quality(i.id) AS score) ph ON true
    CROSS JOIN LATERAL (
      SELECT COALESCE(bool_or(dl.start_at <= v_now), false) AS has_deal,
             min(CASE WHEN dl.start_at > v_now THEN dl.start_at ELSE dl.end_at + interval '1 millisecond' END) AS next_at
      FROM public.item_deals dl
      WHERE dl.inventory_item_id = bi.id AND dl.is_active AND dl.end_at >= v_now AND dl.start_at <= dl.end_at) d
    CROSS JOIN LATERAL (
      SELECT count(*)::int AS views,
             (count(*) FILTER (WHERE e.last_viewed_at >= v_now - interval '30 days'))::int AS views_30,
             (count(*) FILTER (WHERE e.last_viewed_at >= v_now - interval '90 days'))::int AS views_90
      FROM public.item_view_events e WHERE e.inventory_item_id = bi.id) vw
    CROSS JOIN LATERAL (
      SELECT public.catalog_try_ts(CASE WHEN bi.promotion -> 'promoted' = 'true'::jsonb THEN bi.promotion ->> 'start' END) AS s,
             public.catalog_try_ts(CASE WHEN bi.promotion -> 'promoted' = 'true'::jsonb THEN bi.promotion ->> 'end' END) AS e) pw
    CROSS JOIN LATERAL (
      SELECT pw.s, pw.e, COALESCE(bi.promotion -> 'promoted' = 'true'::jsonb, false)
             AND (pw.s IS NULL OR pw.s <= v_now) AND (pw.e IS NULL OR pw.e >= v_now) AS active) p
    WHERE bi.item_id = ANY (p_items)
      AND bi.is_active = true AND bi.item_variant_id IS NULL
      AND i.moderation_status::text = 'approved'
      AND b.is_storefront_visible = true AND l.is_active = true
      AND i.export_available = false
      AND (cat.name = 'Restaurant & Cooked Food' OR i.is_cooked_food = false)
  ),
  scored AS (
    SELECT base.*,
           public.catalog_rank_score(orders_30, orders_90, views_30, views_90, has_deal OR is_promoted,
                                     age_days, avg_rating::float8, rating_count, reliability_mult, photo_quality::integer) AS score,
           CASE WHEN rating_count > 0 AND avg_rating IS NOT NULL
                THEN ((rating_count * avg_rating + 5 * m.mean) / (rating_count + 5))::float8 END AS bayes,
           count(*) OVER (PARTITION BY base.item_id) > 1 AS is_multi,
           min(created_at) OVER (PARTITION BY base.item_id, base.country, base.lane) AS first_at
    FROM base
    CROSS JOIN LATERAL (SELECT COALESCE((SELECT ms.rating_mean FROM public.catalog_market_stats ms
                                         WHERE ms.country = base.country AND ms.lane = base.lane), 0)::numeric AS mean) m
  )
  SELECT id, item_id, location_id, business_id, country, state, lane, category_id, subcategory_id, brand_id,
         currency, collection_ids, buyer_price, is_multi, sellable, CASE WHEN in_stock THEN 0 ELSE 1 END,
         can_accept_orders, created_at, has_deal, is_promoted, LEAST(deal_next, promo_next),
         views, views_30, views_90, orders_30, orders_90, rating_count, avg_rating,
         reliability_mult, 1 + views + CASE WHEN has_deal THEN 5 ELSE 0 END + promo_rel, max_delivery_m,
         score,
         -round(score * 1000000)::bigint,
         -round(((views * (24.0 / 28.0))::float8 + CASE WHEN has_deal OR is_promoted THEN 5 ELSE 0 END
                 + CASE WHEN in_stock THEN 1 ELSE 0 END
                 + GREATEST(0.0, 1.0 - age_days / 30.0) * (8.0 / 12.0)::float8
                 + 1.6::float8 * public.catalog_photo_signal(photo_quality::integer)
                 + CASE WHEN bayes IS NULL THEN 0 ELSE GREATEST(0.0, LEAST(1.0, bayes / 5.0)) END)::float8 * 1000000)::bigint,
         -floor(extract(epoch FROM first_at) * 1000)::bigint,
         -floor(extract(epoch FROM created_at) * 1000)::bigint,
         -orders_30, -orders_90,
         COALESCE(-round(bayes * 1000000000)::bigint, 9000000000000::bigint),
         -rating_count,
         v_now,
         photo_quality
  FROM scored;

  DELETE FROM public.catalog_listings c
  WHERE c.item_id = ANY (p_items) AND NOT EXISTS (SELECT 1 FROM catalog_tmp t WHERE t.id = c.id);
  GET DIAGNOSTICS v_removed = ROW_COUNT;

  IF p_structural_only THEN
    -- Drift = differences that should have arrived through the queue (ignores time-driven inputs).
    SELECT count(*) INTO v_drift FROM catalog_tmp t LEFT JOIN public.catalog_listings c ON c.id = t.id
    WHERE c.id IS NULL OR (c.item_id, c.location_id, c.business_id, c.country, c.state, c.lane, c.category_id, c.subcategory_id, c.brand_id, c.currency, c.collection_ids, c.buyer_price, c.is_multi, c.sellable, c.stock_rank, c.can_accept_orders, c.created_at, c.has_deal, c.is_promoted, c.next_change_at, c.reliability_mult, c.max_delivery_m, c.k_listed, c.k_created, c.photo_quality) IS DISTINCT FROM (t.item_id, t.location_id, t.business_id, t.country, t.state, t.lane, t.category_id, t.subcategory_id, t.brand_id, t.currency, t.collection_ids, t.buyer_price, t.is_multi, t.sellable, t.stock_rank, t.can_accept_orders, t.created_at, t.has_deal, t.is_promoted, t.next_change_at, t.reliability_mult, t.max_delivery_m, t.k_listed, t.k_created, t.photo_quality);
  END IF;

  INSERT INTO public.catalog_listings AS c (id, item_id, location_id, business_id, country, state, lane, category_id, subcategory_id, brand_id, currency, collection_ids, buyer_price, is_multi, sellable, stock_rank, can_accept_orders, created_at, has_deal, is_promoted, next_change_at, views, views_30, views_90, orders_30, orders_90, rating_count, avg_rating, reliability_mult, rel_base, max_delivery_m, score, k_score, k_score_legacy, k_listed, k_created, k_orders30, k_orders90, k_bayes, k_rcount, refreshed_at, photo_quality)
  SELECT id, item_id, location_id, business_id, country, state, lane, category_id, subcategory_id, brand_id, currency, collection_ids, buyer_price, is_multi, sellable, stock_rank, can_accept_orders, created_at, has_deal, is_promoted, next_change_at, views, views_30, views_90, orders_30, orders_90, rating_count, avg_rating, reliability_mult, rel_base, max_delivery_m, score, k_score, k_score_legacy, k_listed, k_created, k_orders30, k_orders90, k_bayes, k_rcount, refreshed_at, photo_quality FROM catalog_tmp
  ON CONFLICT (id) DO UPDATE SET item_id = EXCLUDED.item_id, location_id = EXCLUDED.location_id, business_id = EXCLUDED.business_id, country = EXCLUDED.country, state = EXCLUDED.state, lane = EXCLUDED.lane, category_id = EXCLUDED.category_id, subcategory_id = EXCLUDED.subcategory_id, brand_id = EXCLUDED.brand_id, currency = EXCLUDED.currency, collection_ids = EXCLUDED.collection_ids, buyer_price = EXCLUDED.buyer_price, is_multi = EXCLUDED.is_multi, sellable = EXCLUDED.sellable, stock_rank = EXCLUDED.stock_rank, can_accept_orders = EXCLUDED.can_accept_orders, created_at = EXCLUDED.created_at, has_deal = EXCLUDED.has_deal, is_promoted = EXCLUDED.is_promoted, next_change_at = EXCLUDED.next_change_at, views = EXCLUDED.views, views_30 = EXCLUDED.views_30, views_90 = EXCLUDED.views_90, orders_30 = EXCLUDED.orders_30, orders_90 = EXCLUDED.orders_90, rating_count = EXCLUDED.rating_count, avg_rating = EXCLUDED.avg_rating, reliability_mult = EXCLUDED.reliability_mult, rel_base = EXCLUDED.rel_base, max_delivery_m = EXCLUDED.max_delivery_m, score = EXCLUDED.score, k_score = EXCLUDED.k_score, k_score_legacy = EXCLUDED.k_score_legacy, k_listed = EXCLUDED.k_listed, k_created = EXCLUDED.k_created, k_orders30 = EXCLUDED.k_orders30, k_orders90 = EXCLUDED.k_orders90, k_bayes = EXCLUDED.k_bayes, k_rcount = EXCLUDED.k_rcount, refreshed_at = EXCLUDED.refreshed_at, photo_quality = EXCLUDED.photo_quality
  WHERE (c.item_id, c.location_id, c.business_id, c.country, c.state, c.lane, c.category_id, c.subcategory_id, c.brand_id, c.currency, c.collection_ids, c.buyer_price, c.is_multi, c.sellable, c.stock_rank, c.can_accept_orders, c.created_at, c.has_deal, c.is_promoted, c.next_change_at, c.views, c.views_30, c.views_90, c.orders_30, c.orders_90, c.rating_count, c.avg_rating, c.reliability_mult, c.rel_base, c.max_delivery_m, c.score, c.k_score, c.k_score_legacy, c.k_listed, c.k_created, c.k_orders30, c.k_orders90, c.k_bayes, c.k_rcount, c.photo_quality) IS DISTINCT FROM (EXCLUDED.item_id, EXCLUDED.location_id, EXCLUDED.business_id, EXCLUDED.country, EXCLUDED.state, EXCLUDED.lane, EXCLUDED.category_id, EXCLUDED.subcategory_id, EXCLUDED.brand_id, EXCLUDED.currency, EXCLUDED.collection_ids, EXCLUDED.buyer_price, EXCLUDED.is_multi, EXCLUDED.sellable, EXCLUDED.stock_rank, EXCLUDED.can_accept_orders, EXCLUDED.created_at, EXCLUDED.has_deal, EXCLUDED.is_promoted, EXCLUDED.next_change_at, EXCLUDED.views, EXCLUDED.views_30, EXCLUDED.views_90, EXCLUDED.orders_30, EXCLUDED.orders_90, EXCLUDED.rating_count, EXCLUDED.avg_rating, EXCLUDED.reliability_mult, EXCLUDED.rel_base, EXCLUDED.max_delivery_m, EXCLUDED.score, EXCLUDED.k_score, EXCLUDED.k_score_legacy, EXCLUDED.k_listed, EXCLUDED.k_created, EXCLUDED.k_orders30, EXCLUDED.k_orders90, EXCLUDED.k_bayes, EXCLUDED.k_rcount, EXCLUDED.photo_quality);
  GET DIAGNOSTICS v_written = ROW_COUNT;
  RETURN v_removed + CASE WHEN p_structural_only THEN v_drift ELSE v_written END;
END;
$$;

CREATE OR REPLACE FUNCTION public.catalog_parity_inputs(p_args jsonb)
RETURNS SETOF public.catalog_rpc_result LANGUAGE sql STABLE AS $$
  SELECT jsonb_build_object(
    'mean', COALESCE((SELECT ms.rating_mean FROM public.catalog_market_stats ms
                      WHERE ms.country = a.country AND ms.lane = 'shop'), 0),
    'pending', EXISTS (SELECT 1 FROM public.catalog_dirty)
               OR EXISTS (SELECT 1 FROM public.catalog_sync_state s WHERE s.id = 1 AND s.stats_stale),
    'markets', CASE WHEN a.want_markets THEN (
      SELECT COALESCE(jsonb_object_agg(ms.country, ms.total_all), '{}')
      FROM public.catalog_market_stats ms WHERE ms.lane = 'shop' AND ms.total_all > 0) END,
    'rows', COALESCE((
      SELECT jsonb_object_agg(c.id, jsonb_build_array(
        c.stock_rank, c.views, c.has_deal OR c.is_promoted, c.rating_count, c.avg_rating,
        c.orders_30, c.orders_90, -c.k_listed, -c.k_score_legacy, c.is_multi,
        floor(extract(epoch FROM c.refreshed_at) * 1000)::bigint,
        COALESCE(c.buyer_price, 0),
        -- A recent source change the stored inputs may not include yet.
        ARRAY_REMOVE(ARRAY[
          CASE WHEN EXISTS (SELECT 1 FROM public.item_view_events e WHERE e.inventory_item_id = c.id
                            AND e.last_viewed_at > now() - interval '15 minutes') THEN 'views' END,
          CASE WHEN EXISTS (SELECT 1 FROM public.rating_aggregates r WHERE r.entity_type = 'item' AND r.entity_id = c.item_id
                            AND r.updated_at > now() - interval '15 minutes') THEN 'rating' END,
          CASE WHEN EXISTS (SELECT 1 FROM public.order_items oi JOIN public.orders o ON o.id = oi.order_id
                            WHERE oi.item_id = c.item_id AND (o.created_at > now() - interval '30 minutes'
                                 OR o.created_at BETWEEN now() - interval '30 days 30 minutes' AND now() - interval '30 days'
                                 OR o.created_at BETWEEN now() - interval '90 days 30 minutes' AND now() - interval '90 days')) THEN 'sales' END,
          CASE WHEN c.next_change_at <= now() + interval '2 minutes'
                 OR c.refreshed_at > now() - interval '2 minutes' THEN 'deal' END,
          CASE WHEN EXISTS (SELECT 1 FROM public.item_images im
                            LEFT JOIN public.catalog_photo_scores ps ON ps.image_id = im.id
                            WHERE im.item_id = c.item_id AND (ps.checked_at > now() - interval '15 minutes'
                                 OR im.updated_at > now() - interval '15 minutes')) THEN 'photo' END
        ], NULL),
        c.photo_quality,
        -- Only for the offline impact report: stored retuned key and the key with a neutral photo.
        CASE WHEN a.want_photo THEN jsonb_build_array(-c.k_score,
          round((c.score + 8.0 * (1.0 - public.catalog_photo_signal(c.photo_quality::integer)) * c.reliability_mult) * 1000000)::bigint,
          round((1.6 * (1.0 - public.catalog_photo_signal(c.photo_quality::integer))) * 1000000)::bigint) END
      ))
      FROM public.catalog_listings c WHERE c.id = ANY (a.ids)), '{}')
  )
  FROM (
    SELECT COALESCE((SELECT l.country FROM public.catalog_locations l
                     WHERE l.location_id = (p_args ->> 'location_id')::uuid), p_args ->> 'country') AS country,
           COALESCE((p_args ->> 'markets')::boolean, false) AS want_markets,
           COALESCE((p_args ->> 'photo')::boolean, false) AS want_photo,
           ARRAY(SELECT jsonb_array_elements_text(COALESCE(p_args -> 'ids', '[]'::jsonb))::uuid LIMIT 20000) AS ids
  ) a
$$;

-- The sync worker rewrites existing rows in batches.
INSERT INTO public.catalog_dirty (kind, ref) SELECT DISTINCT 'item', item_id::text FROM public.catalog_listings;

-- Denormalized read model for GET /api/inventory-items (database-side ranking, stage 1).
-- Nothing reads these tables yet. Source data is never written. The backend worker
-- (CatalogSyncService) backfills in batches and drains catalog_dirty.
-- Plain CREATE INDEX: the catalog tables are new and empty. Hasura runs each migration
-- in a transaction, where CONCURRENTLY is not allowed.
SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS public.catalog_locations (
  location_id uuid PRIMARY KEY,
  business_id uuid NOT NULL,
  country text NOT NULL,
  state text NOT NULL,
  city text NOT NULL,
  lat float8,
  lng float8,
  location_name text NOT NULL,
  business_name text NOT NULL
);
CREATE INDEX IF NOT EXISTS catalog_locations_country_idx ON public.catalog_locations (country);
CREATE INDEX IF NOT EXISTS catalog_locations_business_idx ON public.catalog_locations (business_id);

CREATE TABLE IF NOT EXISTS public.catalog_listings (
  id uuid PRIMARY KEY,
  item_id uuid NOT NULL,
  location_id uuid NOT NULL,
  business_id uuid NOT NULL,
  country text NOT NULL,
  state text NOT NULL,
  lane text NOT NULL CHECK (lane IN ('shop', 'food')),
  category_id integer NOT NULL,
  subcategory_id integer NOT NULL,
  brand_id uuid,
  currency text NOT NULL,
  collection_ids uuid[] NOT NULL DEFAULT '{}',
  buyer_price numeric,
  is_multi boolean NOT NULL,
  sellable boolean NOT NULL,
  stock_rank smallint NOT NULL,
  can_accept_orders boolean NOT NULL,
  created_at timestamptz NOT NULL,
  has_deal boolean NOT NULL,
  is_promoted boolean NOT NULL,
  next_change_at timestamptz,
  views integer NOT NULL,
  views_30 integer NOT NULL,
  views_90 integer NOT NULL,
  orders_30 integer NOT NULL,
  orders_90 integer NOT NULL,
  rating_count integer NOT NULL,
  avg_rating numeric,
  reliability_mult float8 NOT NULL,
  rel_base float8 NOT NULL,
  max_delivery_m float8,
  score float8 NOT NULL,
  k_score bigint NOT NULL,
  k_score_legacy bigint NOT NULL,
  k_listed bigint NOT NULL,
  k_created bigint NOT NULL,
  k_orders30 integer NOT NULL,
  k_orders90 integer NOT NULL,
  k_bayes bigint NOT NULL,
  k_rcount integer NOT NULL,
  refreshed_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.catalog_listings IS 'Publicly eligible listings with precomputed sort keys. k_* keys sort ascending. Derived data only.';
COMMENT ON COLUMN public.catalog_listings.k_score_legacy IS 'Pre-retune Recommended formula, kept only for parity comparison.';

CREATE INDEX IF NOT EXISTS catalog_listings_score_idx ON public.catalog_listings (country, lane, stock_rank, k_score, k_listed, item_id);
CREATE INDEX IF NOT EXISTS catalog_listings_legacy_idx ON public.catalog_listings (country, lane, stock_rank, k_score_legacy, k_listed, item_id);
CREATE INDEX IF NOT EXISTS catalog_listings_cat_score_idx ON public.catalog_listings (country, lane, category_id, stock_rank, k_score, k_listed, item_id);
CREATE INDEX IF NOT EXISTS catalog_listings_state_score_idx ON public.catalog_listings (country, lane, state, stock_rank, k_score, k_listed, item_id);
CREATE INDEX IF NOT EXISTS catalog_listings_popular_idx ON public.catalog_listings (country, lane, stock_rank, k_orders30, k_orders90, k_listed, item_id);
CREATE INDEX IF NOT EXISTS catalog_listings_rating_idx ON public.catalog_listings (country, lane, stock_rank, k_bayes, k_rcount, k_listed, item_id);
CREATE INDEX IF NOT EXISTS catalog_listings_newest_idx ON public.catalog_listings (country, lane, stock_rank, k_listed, item_id);
CREATE INDEX IF NOT EXISTS catalog_listings_count_idx ON public.catalog_listings (country, lane, sellable, item_id);
CREATE INDEX IF NOT EXISTS catalog_listings_loc_score_idx ON public.catalog_listings (location_id, lane, stock_rank, k_score, k_listed, item_id);
CREATE INDEX IF NOT EXISTS catalog_listings_business_idx ON public.catalog_listings (business_id, lane, stock_rank, k_score);
CREATE INDEX IF NOT EXISTS catalog_listings_item_idx ON public.catalog_listings (item_id);
CREATE INDEX IF NOT EXISTS catalog_listings_brand_idx ON public.catalog_listings (country, brand_id) WHERE brand_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS catalog_listings_coll_idx ON public.catalog_listings USING gin (collection_ids);
CREATE INDEX IF NOT EXISTS catalog_listings_next_change_idx ON public.catalog_listings (next_change_at) WHERE next_change_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS catalog_listings_created_idx ON public.catalog_listings (created_at);
CREATE INDEX IF NOT EXISTS catalog_listings_aging_idx ON public.catalog_listings (item_id) WHERE views_90 > 0 OR rating_count > 0;

-- Append-only queue. No foreign keys and no upserts, so source writes never wait on a refresh.
CREATE TABLE IF NOT EXISTS public.catalog_dirty (
  seq bigserial PRIMARY KEY,
  kind text NOT NULL,
  ref text NOT NULL,
  enqueued_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.catalog_market_stats (
  country text NOT NULL,
  lane text NOT NULL,
  rating_mean float8 NOT NULL DEFAULT 0,
  total_all integer NOT NULL DEFAULT 0,
  total_sellable integer NOT NULL DEFAULT 0,
  refreshed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (country, lane)
);

CREATE TABLE IF NOT EXISTS public.catalog_item_sales (
  country text NOT NULL,
  item_id uuid NOT NULL,
  d30 integer NOT NULL,
  d90 integer NOT NULL,
  PRIMARY KEY (item_id, country)
);

CREATE TABLE IF NOT EXISTS public.catalog_sync_state (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  backfilled_at timestamptz,
  heartbeat_at timestamptz,
  sweep_running boolean NOT NULL DEFAULT true,
  sweep_cursor uuid,
  sweep_drift integer NOT NULL DEFAULT 0,
  sweep_finished_at timestamptz,
  last_drift integer,
  views_at timestamptz,
  sales_at timestamptz,
  aging_at timestamptz,
  stats_at timestamptz,
  stats_stale boolean NOT NULL DEFAULT false
);
INSERT INTO public.catalog_sync_state (id) VALUES (1) ON CONFLICT DO NOTHING;

-- Return shape for tracked Hasura functions. Never holds rows.
CREATE TABLE IF NOT EXISTS public.catalog_rpc_result (result jsonb);

-- Only caught-up views are scanned every 5 minutes. The table is small (about 4.6k rows on prod).
CREATE INDEX IF NOT EXISTS item_view_events_last_viewed_at_idx ON public.item_view_events (last_viewed_at);

-- ---------------------------------------------------------------- queue triggers
CREATE OR REPLACE FUNCTION public.catalog_dirty_business_inventory() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN INSERT INTO public.catalog_dirty (kind, ref) SELECT DISTINCT 'item', (item_id)::text FROM new_rows; RETURN NULL; END IF;
  IF TG_OP = 'DELETE' THEN INSERT INTO public.catalog_dirty (kind, ref) SELECT DISTINCT 'item', (item_id)::text FROM old_rows; RETURN NULL; END IF;
  IF TG_OP = 'UPDATE' THEN INSERT INTO public.catalog_dirty (kind, ref) SELECT DISTINCT 'item', r::text FROM (SELECT n.item_id AS r FROM new_rows n JOIN old_rows o USING (id) WHERE ROW(n.business_location_id, n.item_id, n.quantity, n.reserved_quantity, n.is_active, n.created_at, n.promotion, n.item_variant_id, n.buyer_price) IS DISTINCT FROM ROW(o.business_location_id, o.item_id, o.quantity, o.reserved_quantity, o.is_active, o.created_at, o.promotion, o.item_variant_id, o.buyer_price) UNION ALL SELECT o.item_id AS r FROM new_rows n JOIN old_rows o USING (id) WHERE n.item_id IS DISTINCT FROM o.item_id) changed; END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER catalog_dirty_insert AFTER INSERT ON public.business_inventory REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION public.catalog_dirty_business_inventory();
CREATE TRIGGER catalog_dirty_update AFTER UPDATE ON public.business_inventory REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION public.catalog_dirty_business_inventory();
CREATE TRIGGER catalog_dirty_delete AFTER DELETE ON public.business_inventory REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION public.catalog_dirty_business_inventory();
CREATE OR REPLACE FUNCTION public.catalog_dirty_items() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN INSERT INTO public.catalog_dirty (kind, ref) SELECT DISTINCT 'item', r::text FROM (SELECT n.id AS r FROM new_rows n JOIN old_rows o USING (id) WHERE ROW(n.item_sub_category_id, n.currency, n.max_delivery_distance, n.brand_id, n.moderation_status, n.export_available, n.is_cooked_food) IS DISTINCT FROM ROW(o.item_sub_category_id, o.currency, o.max_delivery_distance, o.brand_id, o.moderation_status, o.export_available, o.is_cooked_food) UNION ALL SELECT o.id AS r FROM new_rows n JOIN old_rows o USING (id) WHERE n.id IS DISTINCT FROM o.id) changed; END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER catalog_dirty_update AFTER UPDATE ON public.items REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION public.catalog_dirty_items();
CREATE OR REPLACE FUNCTION public.catalog_dirty_item_variants() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN INSERT INTO public.catalog_dirty (kind, ref) SELECT DISTINCT 'item', r::text FROM (SELECT n.item_id AS r FROM new_rows n JOIN old_rows o USING (id) WHERE ROW(n.is_active, n.quantity, n.item_id) IS DISTINCT FROM ROW(o.is_active, o.quantity, o.item_id) UNION ALL SELECT o.item_id AS r FROM new_rows n JOIN old_rows o USING (id) WHERE n.item_id IS DISTINCT FROM o.item_id) changed; END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER catalog_dirty_update AFTER UPDATE ON public.item_variants REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION public.catalog_dirty_item_variants();
CREATE OR REPLACE FUNCTION public.catalog_dirty_item_collections() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN INSERT INTO public.catalog_dirty (kind, ref) SELECT DISTINCT 'item', (item_id)::text FROM new_rows; RETURN NULL; END IF;
  IF TG_OP = 'DELETE' THEN INSERT INTO public.catalog_dirty (kind, ref) SELECT DISTINCT 'item', (item_id)::text FROM old_rows; RETURN NULL; END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER catalog_dirty_insert AFTER INSERT ON public.item_collections REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION public.catalog_dirty_item_collections();
CREATE TRIGGER catalog_dirty_delete AFTER DELETE ON public.item_collections REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION public.catalog_dirty_item_collections();
CREATE OR REPLACE FUNCTION public.catalog_dirty_item_deals() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN INSERT INTO public.catalog_dirty (kind, ref) SELECT DISTINCT 'listing', (inventory_item_id)::text FROM new_rows; RETURN NULL; END IF;
  IF TG_OP = 'DELETE' THEN INSERT INTO public.catalog_dirty (kind, ref) SELECT DISTINCT 'listing', (inventory_item_id)::text FROM old_rows; RETURN NULL; END IF;
  IF TG_OP = 'UPDATE' THEN INSERT INTO public.catalog_dirty (kind, ref) SELECT DISTINCT 'listing', r::text FROM (SELECT n.inventory_item_id AS r FROM new_rows n JOIN old_rows o USING (id) WHERE ROW(n.inventory_item_id, n.start_at, n.end_at, n.is_active) IS DISTINCT FROM ROW(o.inventory_item_id, o.start_at, o.end_at, o.is_active) UNION ALL SELECT o.inventory_item_id AS r FROM new_rows n JOIN old_rows o USING (id) WHERE n.inventory_item_id IS DISTINCT FROM o.inventory_item_id) changed; END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER catalog_dirty_insert AFTER INSERT ON public.item_deals REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION public.catalog_dirty_item_deals();
CREATE TRIGGER catalog_dirty_update AFTER UPDATE ON public.item_deals REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION public.catalog_dirty_item_deals();
CREATE TRIGGER catalog_dirty_delete AFTER DELETE ON public.item_deals REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION public.catalog_dirty_item_deals();
CREATE OR REPLACE FUNCTION public.catalog_dirty_business_locations() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN INSERT INTO public.catalog_dirty (kind, ref) SELECT DISTINCT 'location', (id)::text FROM old_rows; RETURN NULL; END IF;
  IF TG_OP = 'UPDATE' THEN INSERT INTO public.catalog_dirty (kind, ref) SELECT DISTINCT 'location', r::text FROM (SELECT n.id AS r FROM new_rows n JOIN old_rows o USING (id) WHERE ROW(n.business_id, n.name, n.address_id, n.is_active) IS DISTINCT FROM ROW(o.business_id, o.name, o.address_id, o.is_active) UNION ALL SELECT o.id AS r FROM new_rows n JOIN old_rows o USING (id) WHERE n.id IS DISTINCT FROM o.id) changed; END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER catalog_dirty_update AFTER UPDATE ON public.business_locations REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION public.catalog_dirty_business_locations();
CREATE TRIGGER catalog_dirty_delete AFTER DELETE ON public.business_locations REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION public.catalog_dirty_business_locations();
CREATE OR REPLACE FUNCTION public.catalog_dirty_addresses() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN INSERT INTO public.catalog_dirty (kind, ref) SELECT DISTINCT 'address', r::text FROM (SELECT n.id AS r FROM new_rows n JOIN old_rows o USING (id) WHERE ROW(n.city, n.state, n.country, n.latitude, n.longitude) IS DISTINCT FROM ROW(o.city, o.state, o.country, o.latitude, o.longitude) UNION ALL SELECT o.id AS r FROM new_rows n JOIN old_rows o USING (id) WHERE n.id IS DISTINCT FROM o.id) changed; END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER catalog_dirty_update AFTER UPDATE ON public.addresses REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION public.catalog_dirty_addresses();
CREATE OR REPLACE FUNCTION public.catalog_dirty_businesses() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN INSERT INTO public.catalog_dirty (kind, ref) SELECT DISTINCT 'business', r::text FROM (SELECT n.id AS r FROM new_rows n JOIN old_rows o USING (id) WHERE ROW(n.name, n.reliability_tier, n.is_storefront_visible, n.lifecycle_status) IS DISTINCT FROM ROW(o.name, o.reliability_tier, o.is_storefront_visible, o.lifecycle_status) UNION ALL SELECT o.id AS r FROM new_rows n JOIN old_rows o USING (id) WHERE n.id IS DISTINCT FROM o.id) changed; END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER catalog_dirty_update AFTER UPDATE ON public.businesses REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION public.catalog_dirty_businesses();
CREATE OR REPLACE FUNCTION public.catalog_dirty_item_sub_categories() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN INSERT INTO public.catalog_dirty (kind, ref) SELECT DISTINCT 'subcategory', r::text FROM (SELECT n.id AS r FROM new_rows n JOIN old_rows o USING (id) WHERE ROW(n.item_category_id) IS DISTINCT FROM ROW(o.item_category_id) UNION ALL SELECT o.id AS r FROM new_rows n JOIN old_rows o USING (id) WHERE n.id IS DISTINCT FROM o.id) changed; END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER catalog_dirty_update AFTER UPDATE ON public.item_sub_categories REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION public.catalog_dirty_item_sub_categories();
CREATE OR REPLACE FUNCTION public.catalog_dirty_item_categories() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN INSERT INTO public.catalog_dirty (kind, ref) SELECT DISTINCT 'category', r::text FROM (SELECT n.id AS r FROM new_rows n JOIN old_rows o USING (id) WHERE ROW(n.name) IS DISTINCT FROM ROW(o.name) UNION ALL SELECT o.id AS r FROM new_rows n JOIN old_rows o USING (id) WHERE n.id IS DISTINCT FROM o.id) changed; END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER catalog_dirty_update AFTER UPDATE ON public.item_categories REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION public.catalog_dirty_item_categories();

-- ---------------------------------------------------------------- scoring

-- Retuned Recommended score (0-100) without the per-request distance bonus.
CREATE OR REPLACE FUNCTION public.catalog_rank_score(
  p_orders30 integer, p_orders90 integer, p_views30 integer, p_views90 integer,
  p_promoted boolean, p_age_days float8, p_avg float8, p_count integer, p_mult float8
) RETURNS float8 LANGUAGE sql IMMUTABLE AS $$
  SELECT (
      35.0 * (s / (s + 2.0))
    + 28.0 * LEAST(1.0, ln(1.0 + v) / ln(31.0))
    + CASE WHEN p_promoted THEN 15.0 ELSE 0.0 END
    + 12.0 * GREATEST(0.0, LEAST(1.0, 1.0 - p_age_days / 60.0))
    + CASE WHEN p_count > 0 AND p_avg IS NOT NULL
        THEN 10.0 * GREATEST(0.0, LEAST(1.0, ((p_count * p_avg + 20.0) / (p_count + 5.0) - 3.0) / 2.0))
        ELSE 0.0 END
  )::float8 * p_mult
  FROM (SELECT (p_orders30 + 0.5 * (p_orders90 - p_orders30))::float8 AS s,
               (p_views30 + 0.5 * (p_views90 - p_views30))::float8 AS v) x
$$;

-- Tolerant timestamp parse: a malformed promotion date is ignored, as Date.parse is.
CREATE OR REPLACE FUNCTION public.catalog_try_ts(p text) RETURNS timestamptz LANGUAGE plpgsql STABLE AS $$
BEGIN
  IF p IS NULL OR p !~ '^\s*\d{4}-\d{2}-\d{2}' THEN RETURN NULL; END IF;
  RETURN p::timestamptz;
EXCEPTION WHEN others THEN RETURN NULL;
END;
$$;

-- ---------------------------------------------------------------- refresh

CREATE OR REPLACE FUNCTION public.catalog_upsert_locations(p_ids uuid[]) RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.catalog_locations AS c (location_id, business_id, country, state, city, lat, lng, location_name, business_name)
  SELECT l.id, l.business_id, a.country, a.state, a.city, a.latitude, a.longitude, l.name, b.name
  FROM public.business_locations l
  JOIN public.addresses a ON a.id = l.address_id
  JOIN public.businesses b ON b.id = l.business_id
  WHERE l.id = ANY (p_ids)
  ON CONFLICT (location_id) DO UPDATE SET
    business_id = EXCLUDED.business_id, country = EXCLUDED.country, state = EXCLUDED.state, city = EXCLUDED.city,
    lat = EXCLUDED.lat, lng = EXCLUDED.lng, location_name = EXCLUDED.location_name, business_name = EXCLUDED.business_name
  WHERE (c.business_id, c.country, c.state, c.city, c.lat, c.lng, c.location_name, c.business_name)
    IS DISTINCT FROM (EXCLUDED.business_id, EXCLUDED.country, EXCLUDED.state, EXCLUDED.city, EXCLUDED.lat, EXCLUDED.lng, EXCLUDED.location_name, EXCLUDED.business_name);
$$;

CREATE OR REPLACE FUNCTION public.catalog_refresh_stats() RETURNS void LANGUAGE plpgsql AS $$
DECLARE
BEGIN
  CREATE TEMP TABLE IF NOT EXISTS catalog_stats_tmp (country text, lane text, rating_mean float8, total_all int, total_sellable int) ON COMMIT DROP;
  TRUNCATE catalog_stats_tmp;
  INSERT INTO catalog_stats_tmp
  SELECT country, lane,
         COALESCE(sum(avg_rating * rating_count) FILTER (WHERE rating_count > 0)
                  / NULLIF(sum(rating_count) FILTER (WHERE rating_count > 0), 0), 0),
         count(*), count(*) FILTER (WHERE any_sellable)
  FROM (SELECT country, lane, item_id, max(rating_count) rating_count, max(avg_rating) avg_rating, bool_or(sellable) any_sellable
        FROM public.catalog_listings GROUP BY country, lane, item_id) i
  GROUP BY country, lane;

  -- A moved market mean changes the Bayesian key of that market's rated items.
  INSERT INTO public.catalog_dirty (kind, ref)
  SELECT DISTINCT 'item', c.item_id::text
  FROM public.catalog_listings c
  JOIN catalog_stats_tmp t ON t.country = c.country AND t.lane = c.lane
  LEFT JOIN public.catalog_market_stats m ON m.country = c.country AND m.lane = c.lane
  WHERE (c.views_90 > 0 OR c.rating_count > 0) AND c.rating_count > 0
    AND abs(COALESCE(m.rating_mean, 0) - t.rating_mean) > 1e-9;

  DELETE FROM public.catalog_market_stats m
  WHERE NOT EXISTS (SELECT 1 FROM catalog_stats_tmp t WHERE t.country = m.country AND t.lane = m.lane);
  INSERT INTO public.catalog_market_stats AS m (country, lane, rating_mean, total_all, total_sellable, refreshed_at)
  SELECT country, lane, rating_mean, total_all, total_sellable, now() FROM catalog_stats_tmp
  ON CONFLICT (country, lane) DO UPDATE SET rating_mean = EXCLUDED.rating_mean, total_all = EXCLUDED.total_all,
    total_sellable = EXCLUDED.total_sellable, refreshed_at = now();
  UPDATE public.catalog_sync_state SET stats_at = now(), stats_stale = false WHERE id = 1;
END;
$$;

-- Rebuilds every listing of the given items. Returns rows inserted, changed or removed.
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

  INSERT INTO catalog_tmp (id, item_id, location_id, business_id, country, state, lane, category_id, subcategory_id, brand_id, currency, collection_ids, buyer_price, is_multi, sellable, stock_rank, can_accept_orders, created_at, has_deal, is_promoted, next_change_at, views, views_30, views_90, orders_30, orders_90, rating_count, avg_rating, reliability_mult, rel_base, max_delivery_m, score, k_score, k_score_legacy, k_listed, k_created, k_orders30, k_orders90, k_bayes, k_rcount, refreshed_at)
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
           vw.views, vw.views_30, vw.views_90,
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
                                     age_days, avg_rating::float8, rating_count, reliability_mult) AS score,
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
         -round((views + CASE WHEN has_deal OR is_promoted THEN 5 ELSE 0 END
                 + CASE WHEN in_stock THEN 1 ELSE 0 END
                 + GREATEST(0.0, 1.0 - age_days / 30.0)
                 + COALESCE(GREATEST(0.0, LEAST(1.0, bayes / 5.0)), 0))::float8 * 1000000)::bigint,
         -floor(extract(epoch FROM first_at) * 1000)::bigint,
         -floor(extract(epoch FROM created_at) * 1000)::bigint,
         -orders_30, -orders_90,
         COALESCE(-round(bayes * 1000000000)::bigint, 9000000000000::bigint),
         -rating_count,
         v_now
  FROM scored;

  DELETE FROM public.catalog_listings c
  WHERE c.item_id = ANY (p_items) AND NOT EXISTS (SELECT 1 FROM catalog_tmp t WHERE t.id = c.id);
  GET DIAGNOSTICS v_removed = ROW_COUNT;

  IF p_structural_only THEN
    -- Drift = differences that should have arrived through the queue (ignores time-driven inputs).
    SELECT count(*) INTO v_drift FROM catalog_tmp t LEFT JOIN public.catalog_listings c ON c.id = t.id
    WHERE c.id IS NULL OR (c.item_id, c.location_id, c.business_id, c.country, c.state, c.lane, c.category_id, c.subcategory_id, c.brand_id, c.currency, c.collection_ids, c.buyer_price, c.is_multi, c.sellable, c.stock_rank, c.can_accept_orders, c.created_at, c.has_deal, c.is_promoted, c.next_change_at, c.reliability_mult, c.max_delivery_m, c.k_listed, c.k_created) IS DISTINCT FROM (t.item_id, t.location_id, t.business_id, t.country, t.state, t.lane, t.category_id, t.subcategory_id, t.brand_id, t.currency, t.collection_ids, t.buyer_price, t.is_multi, t.sellable, t.stock_rank, t.can_accept_orders, t.created_at, t.has_deal, t.is_promoted, t.next_change_at, t.reliability_mult, t.max_delivery_m, t.k_listed, t.k_created);
  END IF;

  INSERT INTO public.catalog_listings AS c (id, item_id, location_id, business_id, country, state, lane, category_id, subcategory_id, brand_id, currency, collection_ids, buyer_price, is_multi, sellable, stock_rank, can_accept_orders, created_at, has_deal, is_promoted, next_change_at, views, views_30, views_90, orders_30, orders_90, rating_count, avg_rating, reliability_mult, rel_base, max_delivery_m, score, k_score, k_score_legacy, k_listed, k_created, k_orders30, k_orders90, k_bayes, k_rcount, refreshed_at)
  SELECT id, item_id, location_id, business_id, country, state, lane, category_id, subcategory_id, brand_id, currency, collection_ids, buyer_price, is_multi, sellable, stock_rank, can_accept_orders, created_at, has_deal, is_promoted, next_change_at, views, views_30, views_90, orders_30, orders_90, rating_count, avg_rating, reliability_mult, rel_base, max_delivery_m, score, k_score, k_score_legacy, k_listed, k_created, k_orders30, k_orders90, k_bayes, k_rcount, refreshed_at FROM catalog_tmp
  ON CONFLICT (id) DO UPDATE SET item_id = EXCLUDED.item_id, location_id = EXCLUDED.location_id, business_id = EXCLUDED.business_id, country = EXCLUDED.country, state = EXCLUDED.state, lane = EXCLUDED.lane, category_id = EXCLUDED.category_id, subcategory_id = EXCLUDED.subcategory_id, brand_id = EXCLUDED.brand_id, currency = EXCLUDED.currency, collection_ids = EXCLUDED.collection_ids, buyer_price = EXCLUDED.buyer_price, is_multi = EXCLUDED.is_multi, sellable = EXCLUDED.sellable, stock_rank = EXCLUDED.stock_rank, can_accept_orders = EXCLUDED.can_accept_orders, created_at = EXCLUDED.created_at, has_deal = EXCLUDED.has_deal, is_promoted = EXCLUDED.is_promoted, next_change_at = EXCLUDED.next_change_at, views = EXCLUDED.views, views_30 = EXCLUDED.views_30, views_90 = EXCLUDED.views_90, orders_30 = EXCLUDED.orders_30, orders_90 = EXCLUDED.orders_90, rating_count = EXCLUDED.rating_count, avg_rating = EXCLUDED.avg_rating, reliability_mult = EXCLUDED.reliability_mult, rel_base = EXCLUDED.rel_base, max_delivery_m = EXCLUDED.max_delivery_m, score = EXCLUDED.score, k_score = EXCLUDED.k_score, k_score_legacy = EXCLUDED.k_score_legacy, k_listed = EXCLUDED.k_listed, k_created = EXCLUDED.k_created, k_orders30 = EXCLUDED.k_orders30, k_orders90 = EXCLUDED.k_orders90, k_bayes = EXCLUDED.k_bayes, k_rcount = EXCLUDED.k_rcount, refreshed_at = EXCLUDED.refreshed_at
  WHERE (c.item_id, c.location_id, c.business_id, c.country, c.state, c.lane, c.category_id, c.subcategory_id, c.brand_id, c.currency, c.collection_ids, c.buyer_price, c.is_multi, c.sellable, c.stock_rank, c.can_accept_orders, c.created_at, c.has_deal, c.is_promoted, c.next_change_at, c.views, c.views_30, c.views_90, c.orders_30, c.orders_90, c.rating_count, c.avg_rating, c.reliability_mult, c.rel_base, c.max_delivery_m, c.score, c.k_score, c.k_score_legacy, c.k_listed, c.k_created, c.k_orders30, c.k_orders90, c.k_bayes, c.k_rcount) IS DISTINCT FROM (EXCLUDED.item_id, EXCLUDED.location_id, EXCLUDED.business_id, EXCLUDED.country, EXCLUDED.state, EXCLUDED.lane, EXCLUDED.category_id, EXCLUDED.subcategory_id, EXCLUDED.brand_id, EXCLUDED.currency, EXCLUDED.collection_ids, EXCLUDED.buyer_price, EXCLUDED.is_multi, EXCLUDED.sellable, EXCLUDED.stock_rank, EXCLUDED.can_accept_orders, EXCLUDED.created_at, EXCLUDED.has_deal, EXCLUDED.is_promoted, EXCLUDED.next_change_at, EXCLUDED.views, EXCLUDED.views_30, EXCLUDED.views_90, EXCLUDED.orders_30, EXCLUDED.orders_90, EXCLUDED.rating_count, EXCLUDED.avg_rating, EXCLUDED.reliability_mult, EXCLUDED.rel_base, EXCLUDED.max_delivery_m, EXCLUDED.score, EXCLUDED.k_score, EXCLUDED.k_score_legacy, EXCLUDED.k_listed, EXCLUDED.k_created, EXCLUDED.k_orders30, EXCLUDED.k_orders90, EXCLUDED.k_bayes, EXCLUDED.k_rcount);
  GET DIAGNOSTICS v_written = ROW_COUNT;
  RETURN v_removed + CASE WHEN p_structural_only THEN v_drift ELSE v_written END;
END;
$$;

-- Recomputes 30/90-day demand per item and market; queues only items whose counts changed.
CREATE OR REPLACE FUNCTION public.catalog_refresh_sales() RETURNS integer LANGUAGE plpgsql AS $$
DECLARE
  v_changed integer;
BEGIN
  WITH fresh AS MATERIALIZED (
    SELECT a.country::text AS country, oi.item_id,
           (count(*) FILTER (WHERE o.created_at >= now() - interval '30 days'))::int AS d30, count(*)::int AS d90
    FROM public.orders o
    JOIN public.order_items oi ON oi.order_id = o.id
    JOIN public.business_locations l ON l.id = o.business_location_id
    JOIN public.addresses a ON a.id = l.address_id
    WHERE o.created_at >= now() - interval '90 days'
      AND o.current_status::text IN ('pending', 'confirmed', 'preparing', 'ready_for_pickup', 'assigned_to_agent',
                                     'picked_up', 'in_transit', 'out_for_delivery', 'delivered', 'complete')
    GROUP BY 1, 2
  ),
  gone AS (
    DELETE FROM public.catalog_item_sales s
    WHERE NOT EXISTS (SELECT 1 FROM fresh f WHERE f.item_id = s.item_id AND f.country = s.country)
    RETURNING s.item_id
  ),
  up AS (
    INSERT INTO public.catalog_item_sales AS s (country, item_id, d30, d90)
    SELECT country, item_id, d30, d90 FROM fresh
    ON CONFLICT (item_id, country) DO UPDATE SET d30 = EXCLUDED.d30, d90 = EXCLUDED.d90
    WHERE (s.d30, s.d90) IS DISTINCT FROM (EXCLUDED.d30, EXCLUDED.d90)
    RETURNING s.item_id
  ),
  queued AS (
    INSERT INTO public.catalog_dirty (kind, ref)
    SELECT 'item', item_id::text FROM (SELECT item_id FROM gone UNION SELECT item_id FROM up) x
    RETURNING 1
  )
  SELECT count(*) INTO v_changed FROM queued;
  UPDATE public.catalog_sync_state SET sales_at = now() WHERE id = 1;
  RETURN v_changed;
END;
$$;

-- One unit of sync work. Safe to call from several backend instances: only one runs at a time.
CREATE OR REPLACE FUNCTION public.catalog_sync_tick(p_batch integer DEFAULT 300)
RETURNS SETOF public.catalog_rpc_result LANGUAGE plpgsql AS $$
DECLARE
  st public.catalog_sync_state%ROWTYPE;
  v_batch integer := GREATEST(1, LEAST(COALESCE(p_batch, 300), 2000));
  v_seqs bigint[];
  v_items uuid[] := '{}';
  v_locs uuid[] := '{}';
  v_drained integer := 0;
  v_swept integer := 0;
  v_drift integer;
  v_ids uuid[];
  v_left integer;
  v_age float8;
  out_row public.catalog_rpc_result;
BEGIN
  IF NOT pg_try_advisory_xact_lock(hashtext('catalog_sync_tick')) THEN
    out_row.result := jsonb_build_object('locked', true);
    RETURN NEXT out_row; RETURN;
  END IF;
  SELECT * INTO st FROM public.catalog_sync_state WHERE id = 1;

  IF st.sales_at IS NULL OR st.sales_at < now() - interval '10 minutes' THEN
    PERFORM public.catalog_refresh_sales();
  END IF;

  IF st.backfilled_at IS NOT NULL AND (st.views_at IS NULL OR st.views_at < now() - interval '5 minutes') THEN
    INSERT INTO public.catalog_dirty (kind, ref)
    SELECT DISTINCT 'listing', e.inventory_item_id::text FROM public.item_view_events e
    WHERE e.last_viewed_at >= COALESCE(st.views_at, now()) - interval '2 minutes';
    INSERT INTO public.catalog_dirty (kind, ref)
    SELECT 'item', r.entity_id::text FROM public.rating_aggregates r
    WHERE r.entity_type = 'item' AND r.updated_at >= COALESCE(st.views_at, now()) - interval '2 minutes';
    UPDATE public.catalog_sync_state SET views_at = now() WHERE id = 1;
  END IF;

  -- Freshness and view windows age out hourly.
  IF st.backfilled_at IS NOT NULL AND (st.aging_at IS NULL OR st.aging_at < now() - interval '1 hour') THEN
    INSERT INTO public.catalog_dirty (kind, ref)
    SELECT 'item', item_id::text FROM (
      SELECT item_id FROM public.catalog_listings WHERE created_at > now() - interval '61 days'
      UNION SELECT item_id FROM public.catalog_listings WHERE views_90 > 0 OR rating_count > 0) x;
    UPDATE public.catalog_sync_state SET aging_at = now() WHERE id = 1;
  END IF;

  -- Drain the queue. Deleted here in the same transaction, so a failure keeps the entries.
  v_seqs := ARRAY(SELECT seq FROM public.catalog_dirty ORDER BY seq LIMIT v_batch);
  IF cardinality(v_seqs) > 0 THEN
    WITH q AS MATERIALIZED (SELECT DISTINCT kind, ref FROM public.catalog_dirty WHERE seq = ANY (v_seqs))
    SELECT
      ARRAY(SELECT DISTINCT z FROM (
        SELECT ref z FROM (SELECT CASE WHEN kind = 'location' THEN ref::uuid END AS ref FROM q WHERE kind = 'location') q
        UNION ALL SELECT l.id FROM (SELECT CASE WHEN kind = 'address' THEN ref::uuid END AS ref FROM q WHERE kind = 'address') q JOIN public.business_locations l ON l.address_id = q.ref
        UNION ALL SELECT l.id FROM (SELECT CASE WHEN kind = 'business' THEN ref::uuid END AS ref FROM q WHERE kind = 'business') q JOIN public.business_locations l ON l.business_id = q.ref
        UNION ALL SELECT c.location_id FROM (SELECT CASE WHEN kind = 'business' THEN ref::uuid END AS ref FROM q WHERE kind = 'business') q JOIN public.catalog_locations c ON c.business_id = q.ref
      ) y) INTO v_locs
    FROM (SELECT 1) one;

    WITH q AS MATERIALIZED (SELECT DISTINCT kind, ref FROM public.catalog_dirty WHERE seq = ANY (v_seqs))
    SELECT ARRAY(SELECT DISTINCT z FROM (
        SELECT ref z FROM (SELECT CASE WHEN kind = 'item' THEN ref::uuid END AS ref FROM q WHERE kind = 'item') q
        UNION ALL SELECT bi.item_id FROM (SELECT CASE WHEN kind = 'listing' THEN ref::uuid END AS ref FROM q WHERE kind = 'listing') q JOIN public.business_inventory bi ON bi.id = q.ref
        UNION ALL SELECT bi.item_id FROM public.business_inventory bi WHERE bi.business_location_id = ANY (v_locs) AND bi.item_variant_id IS NULL
        UNION ALL SELECT c.item_id FROM public.catalog_listings c WHERE c.location_id = ANY (v_locs)
        UNION ALL SELECT i.id FROM (SELECT CASE WHEN kind = 'subcategory' THEN ref::int END AS ref FROM q WHERE kind = 'subcategory') q JOIN public.items i ON i.item_sub_category_id = q.ref
        UNION ALL SELECT i.id FROM (SELECT CASE WHEN kind = 'category' THEN ref::int END AS ref FROM q WHERE kind = 'category') q JOIN public.item_sub_categories s ON s.item_category_id = q.ref
                  JOIN public.items i ON i.item_sub_category_id = s.id
      ) y) INTO v_items;
    DELETE FROM public.catalog_dirty WHERE seq = ANY (v_seqs);
  END IF;

  v_items := ARRAY(SELECT unnest(v_items) UNION SELECT item_id FROM (
    SELECT item_id FROM public.catalog_listings WHERE next_change_at <= now() LIMIT v_batch) due);

  PERFORM public.catalog_upsert_locations(v_locs);
  IF cardinality(v_locs) > 0 THEN
    DELETE FROM public.catalog_locations c WHERE c.location_id = ANY (v_locs)
      AND NOT EXISTS (SELECT 1 FROM public.business_locations l WHERE l.id = c.location_id);
  END IF;
  -- A store-wide change can fan out widely; push the excess back as single items.
  IF cardinality(v_items) > v_batch THEN
    INSERT INTO public.catalog_dirty (kind, ref) SELECT 'item', x::text FROM unnest(v_items[v_batch + 1:]) x;
    v_items := v_items[1:v_batch];
  END IF;
  v_drained := public.catalog_refresh_items(v_items);

  -- Rolling sweep: initial backfill, then a nightly reconcile.
  IF NOT st.sweep_running AND st.sweep_finished_at < now() - interval '24 hours' THEN
    st.sweep_running := true; st.sweep_cursor := NULL; st.sweep_drift := 0;
  END IF;
  IF st.sweep_running THEN
    v_ids := ARRAY(
      SELECT item_id FROM (
        (SELECT DISTINCT item_id FROM public.business_inventory
          WHERE item_id > COALESCE(st.sweep_cursor, '00000000-0000-0000-0000-000000000000') ORDER BY item_id LIMIT v_batch)
        UNION
        (SELECT DISTINCT item_id FROM public.catalog_listings
          WHERE item_id > COALESCE(st.sweep_cursor, '00000000-0000-0000-0000-000000000000') ORDER BY item_id LIMIT v_batch)
      ) u ORDER BY item_id LIMIT v_batch);
    v_swept := public.catalog_refresh_items(v_ids, true);
    IF cardinality(v_ids) < v_batch THEN
      IF st.backfilled_at IS NOT NULL THEN v_drift := st.sweep_drift + v_swept; END IF;
      UPDATE public.catalog_sync_state SET sweep_running = false, sweep_cursor = NULL, sweep_finished_at = now(),
        last_drift = v_drift, sweep_drift = 0,
        backfilled_at = COALESCE(backfilled_at, now()), views_at = COALESCE(views_at, now()), aging_at = COALESCE(aging_at, now())
      WHERE id = 1;
      PERFORM public.catalog_refresh_stats();
      st.sweep_running := false;
    ELSE
      UPDATE public.catalog_sync_state SET sweep_running = true, sweep_cursor = v_ids[cardinality(v_ids)],
        sweep_drift = st.sweep_drift + v_swept WHERE id = 1;
    END IF;
  END IF;

  IF st.backfilled_at IS NOT NULL AND (v_drained > 0 OR v_swept > 0 OR st.stats_stale) THEN
    IF st.stats_at IS NULL OR st.stats_at < now() - interval '10 seconds' THEN
      PERFORM public.catalog_refresh_stats();
    ELSE
      UPDATE public.catalog_sync_state SET stats_stale = true WHERE id = 1;
    END IF;
  END IF;

  UPDATE public.catalog_sync_state SET heartbeat_at = now() WHERE id = 1;
  SELECT count(*), COALESCE(extract(epoch FROM now() - min(enqueued_at)), 0) INTO v_left, v_age FROM public.catalog_dirty;

  out_row.result := jsonb_build_object('locked', false, 'items', cardinality(v_items), 'changed', v_drained,
    'queue', v_left, 'queue_age_s', round(v_age::numeric, 1), 'sweeping', st.sweep_running, 'drift', v_drift);
  RETURN NEXT out_row;
END;
$$;

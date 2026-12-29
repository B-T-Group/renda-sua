-- Database-side ranking, stage 5: cheapest, fastest, top_rated, deals and relevance browse.
-- No new columns and no resync: sort keys are expression indexes over existing columns, and the
-- few listings with an active deal are priced from item_deals at query time.
SET LOCAL lock_timeout = '5s';

-- Active deal of a listing. Overlapping deals: earliest end, then id.
CREATE OR REPLACE FUNCTION public.catalog_active_deal(p_id uuid, OUT kind text, OUT val float8)
LANGUAGE sql STABLE AS $$
  SELECT d.discount_type::text, d.discount_value::float8 FROM public.item_deals d
  WHERE d.inventory_item_id = p_id AND d.is_active AND d.start_at <= now() AND d.end_at >= now()
  ORDER BY d.end_at, d.id LIMIT 1
$$;

-- Buyer price as clientUnitPrice shows it: rounded half-up to the currency's minor unit.
-- Stored buyer_price keeps fractions in included_in_price mode. Mirrors currencyDecimals in
-- fee-percent.util.ts. Backs an index: changing the body needs a REINDEX.
CREATE OR REPLACE FUNCTION public.catalog_sort_price(p_price numeric, p_currency text) RETURNS float8
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT CASE WHEN p_price IS NULL THEN 'Infinity'::float8
    ELSE round(GREATEST(p_price, 0), CASE WHEN upper(p_currency) IN ('XAF', 'XOF', 'JPY', 'KRW', 'VND', 'CLP', 'UGX', 'RWF', 'BIF', 'DJF', 'KMF', 'GNF', 'PYG', 'VUV', 'XPF') THEN 0 ELSE 2 END)::float8 END
$$;

-- Mirrors buyerSortPrice / dealBuyerPrice in client-price.interceptor.ts.
CREATE OR REPLACE FUNCTION public.catalog_sale_price(p_id uuid, p_price numeric, p_currency text, p_deal boolean) RETURNS float8
LANGUAGE plpgsql STABLE AS $$
DECLARE
  b float8 := public.catalog_sort_price(p_price, p_currency);
  d record;
BEGIN
  IF NOT p_deal OR p_price IS NULL THEN RETURN b; END IF;
  SELECT * INTO d FROM public.catalog_active_deal(p_id);
  IF d.kind = 'percentage' THEN RETURN GREATEST(0.0, b - (b * d.val) / 100.0); END IF;
  IF d.kind = 'fixed' THEN RETURN GREATEST(0.0, b - d.val); END IF;
  RETURN b;
END;
$$;

-- Percentage off the merchant price, as applyDealPrice and the deals comparator compute it.
CREATE OR REPLACE FUNCTION public.catalog_deal_pct(p_id uuid) RETURNS float8
LANGUAGE plpgsql STABLE AS $$
DECLARE
  o float8;
  s float8;
  d record;
BEGIN
  SELECT bi.selling_price::float8 INTO o FROM public.business_inventory bi WHERE bi.id = p_id;
  IF o IS NULL OR o <= 0 THEN RETURN 0; END IF;
  SELECT * INTO d FROM public.catalog_active_deal(p_id);
  s := CASE d.kind WHEN 'percentage' THEN GREATEST(0.0, o * (1.0 - d.val / 100.0))
                   WHEN 'fixed' THEN GREATEST(0.0, o - d.val) ELSE o END;
  RETURN ((o - s) / o) * 100.0;
END;
$$;

-- Full relevance score; same arithmetic order as computeRelevanceScore.
CREATE OR REPLACE FUNCTION public.catalog_rel_score(r public.catalog_listings, p_near jsonb, p_hist jsonb)
RETURNS float8 LANGUAGE plpgsql STABLE AS $$
DECLARE
  m float8 := (p_near ->> r.location_id::text)::float8;
  s float8 := r.rel_base;
BEGIN
  IF p_hist <> '{}' THEN
    IF p_hist -> 'inv' ? r.id::text THEN s := s + 500; END IF;
    IF p_hist -> 'item' ? r.item_id::text THEN s := s + 100; END IF;
    IF p_hist -> 'brand' ? r.brand_id::text THEN s := s + 30; END IF;
    IF p_hist -> 'cat' ? r.category_id::text THEN s := s + 20; END IF;
  END IF;
  IF m IS NOT NULL THEN s := s + GREATEST(0.0, 50.0 - m / 1000.0); END IF;
  s := s * r.reliability_mult;
  IF r.max_delivery_m IS NOT NULL AND m > r.max_delivery_m THEN s := s * 0.25; END IF;
  RETURN s;
END;
$$;

CREATE INDEX IF NOT EXISTS catalog_listings_price_idx ON public.catalog_listings
  (country, lane, (public.catalog_sort_price(buyer_price, currency)), k_created, id) WHERE NOT has_deal;
CREATE INDEX IF NOT EXISTS catalog_listings_created_idx ON public.catalog_listings (country, lane, k_created, id);
CREATE INDEX IF NOT EXISTS catalog_listings_loc_created_idx ON public.catalog_listings (location_id, lane, k_created, id);
CREATE INDEX IF NOT EXISTS catalog_listings_top_rated_idx ON public.catalog_listings
  (country, lane, (-COALESCE(avg_rating, 0)::float8), k_rcount, k_created, id) WHERE can_accept_orders;
CREATE INDEX IF NOT EXISTS catalog_listings_deal_idx ON public.catalog_listings (country, lane) WHERE has_deal;
CREATE INDEX IF NOT EXISTS catalog_listings_rel_idx ON public.catalog_listings
  (country, lane, (-(rel_base * reliability_mult)), k_created, id);
CREATE INDEX IF NOT EXISTS catalog_listings_rel_stock_idx ON public.catalog_listings
  (country, lane, stock_rank, (-(rel_base * reliability_mult)), k_created, id);

-- One page for the classic sorts. p_f is catalog_page's filter over alias {a}.
-- Exact top-k merge: rows whose key is static come from an index (at most k), and only rows
-- whose key depends on the request or on a deal are scored here.
CREATE OR REPLACE FUNCTION public.catalog_classic_page(
  p_sort text, p_f text, p_dedupe boolean, p_near jsonb, p_hist jsonb, p_limit int, p_offset int
) RETURNS jsonb LANGUAGE plpgsql STABLE AS $$
DECLARE
  v_k int := p_offset + p_limit;
  v_near uuid[] := ARRAY(SELECT n.key::uuid FROM jsonb_each(p_near) n);
  v_g text := '0';
  v_k1 text;
  v_k2 text := '0::float8';
  v_static text;      -- static ordering, matching an index
  v_adj text := '';   -- rows scored outside the index
  v_extra text := ''; -- rows added around the cut
  v_w text;
  v_rows jsonb;
  v_hist text[] := '{}';
BEGIN
  CASE p_sort
  WHEN 'cheapest' THEN
    v_k1 := 'public.catalog_sale_price({a}.id, {a}.buyer_price, {a}.currency, {a}.has_deal)';
    v_k2 := 'COALESCE(($1 ->> {a}.location_id::text)::float8, ''Infinity''::float8)';
    v_static := 'public.catalog_sort_price(c.buyer_price, c.currency)';
    v_adj := 'c.has_deal';
    -- Distance only breaks price ties, so nearby rows matter only inside the cut's tie group.
    IF cardinality(v_near) > 0 THEN
      v_extra := format('SELECT c.id, c.item_id, 0 AS g, %1$s AS k1, ($1 ->> c.location_id::text)::float8 AS k2, c.k_created AS k3
        FROM public.catalog_listings c WHERE {w} AND NOT c.has_deal AND c.location_id = ANY ($3)
        AND %1$s = (SELECT max(r.k1) FROM rest r HAVING count(*) = %2$s)', v_static, v_k);
    END IF;
  WHEN 'fastest' THEN
    v_k1 := 'COALESCE(($1 ->> {a}.location_id::text)::float8, ''Infinity''::float8)';
    v_static := '''Infinity''::float8';
    IF cardinality(v_near) > 0 THEN v_adj := 'c.location_id = ANY ($3)'; END IF;
  WHEN 'top_rated' THEN
    v_k1 := '-COALESCE({a}.avg_rating, 0)::float8';
    v_k2 := '{a}.k_rcount::float8';
    v_static := '-COALESCE(c.avg_rating, 0)::float8';
  WHEN 'deals' THEN
    v_k1 := '-public.catalog_deal_pct({a}.id)';
    v_adj := 'true';
  WHEN 'relevance', 'relevance_stock' THEN
    IF p_sort = 'relevance_stock' THEN v_g := '{a}.stock_rank::int'; END IF;
    v_k1 := '-public.catalog_rel_score({a}, $1, $2)';
    v_static := '-(c.rel_base * c.reliability_mult)';
    IF p_hist ? 'inv' THEN v_hist := v_hist || format('c.id = ANY (%L::uuid[])', ARRAY(SELECT jsonb_object_keys(p_hist -> 'inv'))); END IF;
    IF p_hist ? 'item' THEN v_hist := v_hist || format('c.item_id = ANY (%L::uuid[])', ARRAY(SELECT jsonb_object_keys(p_hist -> 'item'))); END IF;
    IF p_hist ? 'brand' THEN v_hist := v_hist || format('(c.brand_id IS NOT NULL AND c.brand_id = ANY (%L::uuid[]))', ARRAY(SELECT jsonb_object_keys(p_hist -> 'brand'))); END IF;
    IF p_hist ? 'cat' THEN v_hist := v_hist || format('c.category_id = ANY (%L::int[])', ARRAY(SELECT jsonb_object_keys(p_hist -> 'cat'))); END IF;
    IF cardinality(v_near) > 0 THEN v_hist := v_hist || 'c.location_id = ANY ($3)'::text; END IF;
    v_adj := array_to_string(v_hist, ' OR ');
  ELSE RAISE EXCEPTION 'catalog_page: bad sort';
  END CASE;

  v_w := replace(p_f, '{a}', 'c');
  IF p_dedupe THEN
    -- The representative listing wins by the same comparator as the list.
    v_w := v_w || ' AND (NOT c.is_multi OR NOT EXISTS (SELECT 1 FROM public.catalog_listings o WHERE o.item_id = c.item_id AND o.id <> c.id AND '
      || replace(p_f, '{a}', 'o') || ' AND ('
      || replace(format('%s, %s, %s, {a}.k_created, {a}.id', v_g, v_k1, v_k2), '{a}', 'o') || ') < ('
      || replace(format('%s, %s, %s, {a}.k_created, {a}.id', v_g, v_k1, v_k2), '{a}', 'c') || ')))';
  END IF;

  EXECUTE format($q$
    WITH rest AS MATERIALIZED (%1$s),
    cand AS (
      SELECT * FROM rest
      %2$s
      %3$s),
    page AS (SELECT * FROM cand ORDER BY g, k1, k2, k3, id LIMIT %4$s OFFSET %5$s)
    SELECT COALESCE(jsonb_agg(jsonb_build_array(id, item_id) ORDER BY g, k1, k2, k3, id), '[]') FROM page
  $q$,
    CASE WHEN v_static IS NULL THEN 'SELECT NULL::uuid AS id, NULL::uuid AS item_id, 0 AS g, 0::float8 AS k1, 0::float8 AS k2, 0::bigint AS k3 WHERE false'
    ELSE format('SELECT c.id, c.item_id, %s AS g, %s AS k1, %s AS k2, c.k_created AS k3 FROM public.catalog_listings c WHERE %s%s ORDER BY %s%sc.k_created, c.id LIMIT %s',
      replace(v_g, '{a}', 'c'), v_static, replace(v_k2, '{a}', 'c'), v_w,
      CASE WHEN v_adj = '' THEN '' WHEN p_sort = 'cheapest' THEN ' AND NOT c.has_deal' ELSE ' AND NOT (' || v_adj || ')' END,
      CASE WHEN p_sort = 'relevance_stock' THEN 'c.stock_rank, ' ELSE '' END,
      CASE p_sort WHEN 'fastest' THEN '' WHEN 'top_rated' THEN v_static || ', c.k_rcount, ' ELSE v_static || ', ' END,
      v_k) END,
    CASE WHEN v_adj = '' THEN '' ELSE format('UNION ALL SELECT c.id, c.item_id, %s, %s, %s, c.k_created FROM public.catalog_listings c WHERE %s AND (%s)',
      replace(v_g, '{a}', 'c'), replace(v_k1, '{a}', 'c'), replace(v_k2, '{a}', 'c'), v_w, v_adj) END,
    CASE WHEN v_extra = '' THEN '' ELSE 'UNION ' || replace(v_extra, '{w}', v_w) END,
    p_limit, p_offset)
  INTO v_rows USING p_near, p_hist, v_near;
  RETURN v_rows;
END;
$$;

-- catalog_page: same body as 20261229170000_catalog_city_area, plus the classic sorts.
CREATE OR REPLACE FUNCTION public.catalog_page(p_args jsonb)
RETURNS SETOF public.catalog_rpc_result LANGUAGE plpgsql STABLE AS $$
DECLARE
  v_country text := p_args ->> 'country';
  v_lane text := COALESCE(p_args ->> 'lane', 'shop');
  v_sort text := COALESCE(p_args ->> 'sort', 'recommended');
  v_limit int := GREATEST(1, LEAST(COALESCE((p_args ->> 'limit')::int, 20), 100));
  v_offset int := GREATEST(0, COALESCE((p_args ->> 'offset')::int, 0));
  v_all boolean := COALESCE((p_args ->> 'include_unavailable')::boolean, false);
  v_loc uuid := (p_args ->> 'location_id')::uuid;
  v_biz uuid := (p_args ->> 'business_id')::uuid;
  v_near jsonb := COALESCE(p_args -> 'near', '{}');
  v_origin jsonb := p_args -> 'origin';
  -- history {inv,item,brand,cat: [ids]} becomes sets for constant-time lookup.
  v_hist jsonb := COALESCE((SELECT jsonb_object_agg(h.key, (SELECT COALESCE(jsonb_object_agg(e, true), '{}') FROM jsonb_array_elements_text(h.value) e))
                            FROM jsonb_each(p_args -> 'history') h), '{}');
  v_key text := 'k_score';
  v_maxbonus float8 := 15;
  v_f text;
  v_w text;
  v_plain text;
  v_dedupe text := '';
  v_keys text;
  v_order text;
  v_ids int[];
  v_uuids uuid[];
  v_filtered boolean := false;
  v_total int;
  v_rows jsonb;
  v_nearids uuid[];
  v_k int;
  st public.catalog_sync_state%ROWTYPE;
  out_row public.catalog_rpc_result;
  v_text text;
  d_horizon constant int := 500;
  d_id uuid[]; d_item uuid[]; d_biz uuid[]; d_rank smallint[]; d_pick int[];
  d_more boolean; d_group smallint; d_gw text; d_k text; d_bonus jsonb; d_state text;
  d_n int; d_split int; d_need int;
  v_classic boolean := v_sort IN ('cheapest', 'fastest', 'top_rated', 'deals', 'relevance', 'relevance_stock');
BEGIN
  SELECT * INTO st FROM public.catalog_sync_state WHERE id = 1;
  IF st.backfilled_at IS NULL OR st.heartbeat_at IS NULL OR st.heartbeat_at < now() - interval '2 minutes'
     OR EXISTS (SELECT 1 FROM (SELECT enqueued_at FROM public.catalog_dirty ORDER BY seq LIMIT 1) d WHERE d.enqueued_at < now() - interval '2 minutes') THEN
    out_row.result := jsonb_build_object('error', 'stale');
    RETURN NEXT out_row; RETURN;
  END IF;
  IF v_lane NOT IN ('shop', 'food') THEN RAISE EXCEPTION 'catalog_page: bad lane'; END IF;
  IF v_offset > 100000 THEN RAISE EXCEPTION 'catalog_page: offset too deep'; END IF;

  IF v_sort = 'recommended_legacy' THEN v_key := 'k_score_legacy'; v_maxbonus := 2; END IF;
  v_keys := CASE v_sort
    WHEN 'recommended' THEN 'k_score,k_listed,item_id'
    WHEN 'recommended_legacy' THEN 'k_score_legacy,k_listed,item_id'
    WHEN 'popular' THEN 'k_orders30,k_orders90,k_listed,item_id'
    WHEN 'rating' THEN 'k_bayes,k_rcount,k_listed,item_id'
    WHEN 'newest' THEN 'k_listed,item_id' END;
  IF v_classic THEN v_keys := 'k_created,id'; END IF;
  IF v_keys IS NULL THEN RAISE EXCEPTION 'catalog_page: bad sort'; END IF;
  v_keys := 'stock_rank,' || v_keys;
  v_order := 'c.' || replace(v_keys, ',', ', c.');

  -- Filters over alias {a}, reused for both sides of the dedupe.
  IF v_loc IS NOT NULL THEN
    SELECT country INTO v_country FROM public.catalog_locations WHERE location_id = v_loc;
    IF NOT FOUND THEN
      -- A store created in the last few seconds may not be indexed yet.
      IF EXISTS (SELECT 1 FROM public.business_inventory bi WHERE bi.business_location_id = v_loc)
         AND EXISTS (SELECT 1 FROM public.catalog_dirty) THEN
        out_row.result := jsonb_build_object('error', 'pending');
      ELSE
        out_row.result := jsonb_build_object('total', 0, 'rows', '[]'::jsonb);
      END IF;
      RETURN NEXT out_row; RETURN;
    END IF;
  END IF;
  IF COALESCE(v_country, '') = '' THEN RAISE EXCEPTION 'catalog_page: country required'; END IF;

  v_f := format('{a}.country = %L AND {a}.lane = %L', v_country, v_lane);
  IF NOT v_all THEN v_f := v_f || ' AND {a}.sellable'; END IF;
  v_plain := v_f;

  IF v_loc IS NOT NULL THEN
    v_f := v_f || format(' AND {a}.location_id = %L::uuid', v_loc);
  ELSIF COALESCE(p_args ->> 'state', '') <> '' THEN
    v_f := v_f || format(' AND {a}.state = %L', p_args ->> 'state');
  END IF;
  IF v_biz IS NOT NULL THEN v_f := v_f || format(' AND {a}.business_id = %L::uuid', v_biz); END IF;
  IF COALESCE(p_args ->> 'category', '') <> '' THEN
    v_ids := ARRAY(SELECT id FROM public.item_categories WHERE name ILIKE '%' || (p_args ->> 'category') || '%');
    v_f := v_f || CASE WHEN cardinality(v_ids) = 1 THEN format(' AND {a}.category_id = %s', v_ids[1])
                       ELSE format(' AND {a}.category_id = ANY (%L::int[])', v_ids) END;
  END IF;
  IF COALESCE(p_args ->> 'subcategory', '') <> '' THEN
    v_ids := ARRAY(SELECT id FROM public.item_sub_categories WHERE name = p_args ->> 'subcategory');
    v_f := v_f || format(' AND {a}.subcategory_id = ANY (%L::int[])', v_ids);
  END IF;
  IF COALESCE(p_args ->> 'brand', '') <> '' THEN
    v_uuids := ARRAY(SELECT id FROM public.brands WHERE name ILIKE '%' || (p_args ->> 'brand') || '%');
    v_f := v_f || format(' AND {a}.brand_id = ANY (%L::uuid[])', v_uuids);
  END IF;
  IF COALESCE(p_args ->> 'location_name', '') <> '' THEN
    v_uuids := ARRAY(SELECT location_id FROM public.catalog_locations WHERE country = v_country AND location_name = p_args ->> 'location_name');
    v_f := v_f || format(' AND {a}.location_id = ANY (%L::uuid[])', v_uuids);
  END IF;
  IF COALESCE(p_args ->> 'business_name', '') <> '' THEN
    v_uuids := ARRAY(SELECT DISTINCT business_id FROM public.catalog_locations WHERE country = v_country AND business_name = p_args ->> 'business_name');
    v_f := v_f || format(' AND {a}.business_id = ANY (%L::uuid[])', v_uuids);
  END IF;
  IF COALESCE(p_args ->> 'collection', '') <> '' THEN
    v_uuids := ARRAY(SELECT id FROM public.collections WHERE slug = p_args ->> 'collection');
    v_f := v_f || CASE WHEN cardinality(v_uuids) = 0 THEN ' AND false'
                       ELSE format(' AND {a}.collection_ids @> %L::uuid[]', v_uuids[1:1]) END;
  END IF;
  IF p_args ->> 'min_price' IS NOT NULL THEN v_f := v_f || format(' AND {a}.buyer_price >= %L::numeric', (p_args ->> 'min_price')::numeric); END IF;
  IF p_args ->> 'max_price' IS NOT NULL THEN v_f := v_f || format(' AND {a}.buyer_price <= %L::numeric', (p_args ->> 'max_price')::numeric); END IF;
  IF COALESCE(p_args ->> 'currency', '') <> '' THEN v_f := v_f || format(' AND {a}.currency = %L', p_args ->> 'currency'); END IF;
  IF v_sort IN ('top_rated', 'deals') THEN v_f := v_f || ' AND {a}.can_accept_orders'; END IF;
  IF v_sort = 'deals' THEN v_f := v_f || ' AND {a}.has_deal'; END IF;
  v_filtered := v_f <> v_plain;

  -- Count.
  v_total := (p_args ->> 'total')::int;
  IF v_total IS NULL THEN
    IF NOT v_filtered THEN
      SELECT COALESCE((SELECT CASE WHEN v_all THEN total_all ELSE total_sellable END
                       FROM public.catalog_market_stats WHERE country = v_country AND lane = v_lane), 0) INTO v_total;
      IF v_total = 0 THEN
        EXECUTE 'SELECT count(DISTINCT c.item_id) FROM public.catalog_listings c WHERE ' || replace(v_f, '{a}', 'c') INTO v_total;
      END IF;
    ELSIF v_loc IS NOT NULL THEN
      EXECUTE 'SELECT count(*) FROM public.catalog_listings c WHERE ' || replace(v_f, '{a}', 'c') INTO v_total;
    ELSE
      EXECUTE 'SELECT count(DISTINCT c.item_id) FROM public.catalog_listings c WHERE ' || replace(v_f, '{a}', 'c') INTO v_total;
    END IF;
  END IF;
  IF v_total = 0 THEN
    out_row.result := jsonb_build_object('total', 0, 'rows', '[]'::jsonb);
    RETURN NEXT out_row; RETURN;
  END IF;

  IF v_origin IS NOT NULL AND jsonb_typeof(v_origin) = 'object' THEN
    SELECT COALESCE(jsonb_object_agg(l.location_id, public.catalog_haversine_m(
             (v_origin ->> 'lat')::float8, (v_origin ->> 'lng')::float8, l.lat, l.lng)), '{}')
      INTO v_near
    FROM public.catalog_locations l
    WHERE l.lat IS NOT NULL AND l.lng IS NOT NULL AND l.country = v_country
      AND public.catalog_same_city(v_origin ->> 'country', v_origin ->> 'state', v_origin ->> 'city',
            (v_origin ->> 'lat')::float8, (v_origin ->> 'lng')::float8, l.country, l.state, l.city, l.lat, l.lng);
  END IF;

  IF v_classic THEN
    v_rows := public.catalog_classic_page(v_sort, v_f, v_loc IS NULL, v_near, v_hist, v_limit, v_offset);
    out_row.result := jsonb_build_object('total', v_total, 'rows', v_rows);
    RETURN NEXT out_row; RETURN;
  END IF;

  -- Keep c only when no sibling that passes the same filters outranks it.
  IF v_loc IS NULL THEN
    v_text := 'public.catalog_rep_score(%s, $1, $2)';
    v_dedupe := ' AND (NOT c.is_multi OR NOT EXISTS (SELECT 1 FROM public.catalog_listings o WHERE o.item_id = c.item_id AND o.id <> c.id AND '
      || replace(v_f, '{a}', 'o') || ' AND (o.stock_rank, ' || format('-(' || v_text || ')', 'o') || ', o.k_created, o.id) < (c.stock_rank, '
      || format('-(' || v_text || ')', 'c') || ', c.k_created, c.id)))';
  END IF;
  v_w := replace(v_f, '{a}', 'c') || v_dedupe;

  IF v_sort IN ('recommended', 'recommended_legacy') AND v_near <> '{}' AND v_loc IS NULL THEN
    v_nearids := ARRAY(SELECT n.key::uuid FROM jsonb_each_text(v_near) n WHERE n.value::float8 < 50000
                         AND (v_loc IS NULL OR n.key::uuid = v_loc));
  END IF;

  IF v_sort IN ('recommended', 'recommended_legacy') AND v_loc IS NULL AND v_biz IS NULL
     AND COALESCE(p_args ->> 'location_name', '') = '' AND COALESCE(p_args ->> 'business_name', '') = ''
     AND COALESCE((p_args ->> 'diversify')::boolean, true) THEN
    -- Per-business diversity over a bounded prefix; mirrors diversifyByStore in store-diversity.ts.
    SELECT array_agg(s.id ORDER BY s.o), array_agg(s.item_id ORDER BY s.o), array_agg(s.business_id ORDER BY s.o), array_agg(s.stock_rank ORDER BY s.o)
      INTO d_id, d_item, d_biz, d_rank
    FROM public.catalog_rank_slice(v_w, v_key, v_maxbonus, v_near, v_hist, v_nearids, d_horizon + 1, 0) WITH ORDINALITY s(id, item_id, business_id, stock_rank, k, k_listed, o);
    d_more := COALESCE(cardinality(d_id), 0) > d_horizon;
    IF d_more THEN
      d_group := d_rank[d_horizon];
      d_id := d_id[1:d_horizon];
      d_gw := v_w || format(' AND c.stock_rank = %s', d_group);
      -- Adjusted key for probes inside one business, which holds few rows.
      d_k := CASE WHEN COALESCE(cardinality(v_nearids), 0) = 0 THEN format('c.%I', v_key)
        ELSE format('(c.%I - COALESCE(($5 ->> c.location_id::text)::bigint, 0))', v_key) END;
      SELECT COALESCE(jsonb_object_agg(n.key, round(v_maxbonus * GREATEST(0.0, 1.0 - n.value::float8 / 50000.0) * 1000000)::bigint), '{}')
        INTO d_bonus FROM jsonb_each_text(v_near) n WHERE n.key::uuid = ANY (COALESCE(v_nearids, '{}'));
      d_state := CASE WHEN COALESCE(p_args ->> 'state', '') <> '' THEN p_args ->> 'state' END;
      EXECUTE format($q$
        WITH biz AS (SELECT DISTINCT l.business_id FROM public.catalog_locations l
                     WHERE l.country = $6 AND ($7::text IS NULL OR l.state = $7)),
        top AS (
          SELECT biz.business_id FROM biz CROSS JOIN LATERAL (
            SELECT %1$s AS k, c.k_listed, c.item_id FROM public.catalog_listings c
            WHERE c.business_id = biz.business_id AND %2$s ORDER BY %1$s, c.k_listed, c.item_id LIMIT 1) b
          ORDER BY b.k, b.k_listed, b.item_id LIMIT %3$s),
        cand AS (
          SELECT c.id, c.item_id, c.business_id, c.stock_rank, %1$s AS k, c.k_listed
          FROM public.catalog_listings c WHERE c.id = ANY ($4)
          UNION
          SELECT x.* FROM top CROSS JOIN LATERAL (
            SELECT c.id, c.item_id, c.business_id, c.stock_rank, %1$s AS k, c.k_listed FROM public.catalog_listings c
            WHERE c.business_id = top.business_id AND %2$s ORDER BY %1$s, c.k_listed, c.item_id LIMIT %4$s) x)
        SELECT array_agg(cand.id ORDER BY cand.stock_rank, cand.k, cand.k_listed, cand.item_id),
               array_agg(cand.item_id ORDER BY cand.stock_rank, cand.k, cand.k_listed, cand.item_id),
               array_agg(cand.business_id ORDER BY cand.stock_rank, cand.k, cand.k_listed, cand.item_id),
               array_agg(cand.stock_rank ORDER BY cand.stock_rank, cand.k, cand.k_listed, cand.item_id)
        FROM cand
      $q$, d_k, d_gw, 16, (d_horizon / 25) * 4)
      INTO d_id, d_item, d_biz, d_rank USING v_near, v_hist, v_nearids, d_id, d_bonus, v_country, d_state;
    END IF;
    d_n := COALESCE(cardinality(d_id), 0);
    d_split := COALESCE(array_position(d_rank, 1::smallint) - 1, d_n);
    d_need := LEAST(d_horizon, v_offset + v_limit);
    d_pick := public.catalog_diversify(d_biz[1:d_split], d_need);
    IF cardinality(d_pick) < d_need AND d_split < d_n THEN
      d_pick := d_pick || ARRAY(SELECT p + d_split FROM unnest(public.catalog_diversify(d_biz[d_split + 1:d_n], d_need - cardinality(d_pick))) WITH ORDINALITY t(p, o) ORDER BY o);
    END IF;
    SELECT COALESCE(jsonb_agg(jsonb_build_array(d_id[t.p], d_item[t.p]) ORDER BY t.o), '[]') INTO v_rows
    FROM unnest(d_pick) WITH ORDINALITY t(p, o) WHERE t.o > v_offset AND t.o <= v_offset + v_limit;
    IF d_more AND v_offset + v_limit > d_horizon THEN
      SELECT v_rows || COALESCE(jsonb_agg(jsonb_build_array(s.id, s.item_id) ORDER BY s.o), '[]') INTO v_rows
      FROM public.catalog_rank_slice(v_w, v_key, v_maxbonus, v_near, v_hist, v_nearids,
             v_limit - jsonb_array_length(v_rows), GREATEST(0, v_offset - d_horizon),
             ARRAY(SELECT d_id[p] FROM unnest(d_pick) p)) WITH ORDINALITY s(id, item_id, business_id, stock_rank, k, k_listed, o);
    END IF;
    out_row.result := jsonb_build_object('total', v_total, 'rows', v_rows);
    RETURN NEXT out_row; RETURN;
  END IF;

  IF COALESCE(cardinality(v_nearids), 0) = 0 THEN
    EXECUTE format('SELECT COALESCE(jsonb_agg(jsonb_build_array(id, item_id) ORDER BY %s), ''[]'') FROM (SELECT c.id, %s FROM public.catalog_listings c WHERE %s ORDER BY %s LIMIT %s OFFSET %s) p',
        v_keys, v_order, v_w, v_order, v_limit, v_offset)
      INTO v_rows USING v_near, v_hist;
  ELSE
    -- Exact merge: the best k rows outside nearby stores, plus each nearby store's own best k.
    v_k := v_offset + v_limit;
    EXECUTE format($q$
      WITH near AS MATERIALIZED (
        SELECT n.key::uuid AS loc, round(%1$s::float8 * GREATEST(0.0, 1.0 - n.value::float8 / 50000.0) * 1000000)::bigint AS bonus
        FROM jsonb_each_text($1) n WHERE n.key::uuid = ANY ($3)),
      rest AS MATERIALIZED (
        SELECT c.id, c.item_id, c.stock_rank, c.%2$I AS k, c.k_listed FROM public.catalog_listings c
        WHERE %3$s AND c.location_id <> ALL ($3) ORDER BY %4$s LIMIT %5$s),
      cut AS MATERIALIZED (
        SELECT CASE WHEN count(*) = %5$s THEN (array_agg(stock_rank ORDER BY stock_rank DESC, k DESC))[1] END AS r,
               (array_agg(k ORDER BY stock_rank DESC, k DESC))[1] AS k FROM rest),
      boosted AS (
        SELECT x.* FROM near CROSS JOIN cut CROSS JOIN LATERAL (
          SELECT c.id, c.item_id, c.stock_rank, c.%2$I - near.bonus AS k, c.k_listed FROM public.catalog_listings c
          WHERE c.location_id = near.loc AND %3$s
            AND (cut.r IS NULL OR c.stock_rank < cut.r OR (c.stock_rank = cut.r AND c.%2$I <= cut.k + near.bonus))
          ORDER BY %4$s LIMIT %5$s) x),
      page AS (
        SELECT * FROM (SELECT * FROM rest UNION ALL SELECT * FROM boosted) u
        ORDER BY stock_rank, k, k_listed, item_id LIMIT %6$s OFFSET %7$s)
      SELECT COALESCE(jsonb_agg(jsonb_build_array(id, item_id) ORDER BY stock_rank, k, k_listed, item_id), '[]') FROM page
    $q$, v_maxbonus, v_key, v_w, v_order, v_k, v_limit, v_offset)
      INTO v_rows USING v_near, v_hist, v_nearids;
  END IF;

  out_row.result := jsonb_build_object('total', v_total, 'rows', v_rows);
  RETURN NEXT out_row;
END;
$$;

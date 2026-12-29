-- Same-city distance bonus for Douala and Yaoundé stores whose city is saved as a
-- neighbourhood (Akwa, Deido, "Centre ville"...) or whose shopper origin Google labels with a
-- neighbourhood. Mirrors cityAreaOf / sameCatalogCity in apps/backend/src/common/same-region.util.ts
-- (kept in parity by catalog-city-area.pg.spec).

CREATE OR REPLACE FUNCTION public.catalog_has_phrase(p_text text, p_phrase text) RETURNS boolean
LANGUAGE sql IMMUTABLE AS $$
  SELECT p_text = p_phrase OR p_text LIKE p_phrase || ' %' OR p_text LIKE '% ' || p_phrase
      OR position(' ' || p_phrase || ' ' IN p_text) > 0
$$;

-- Area from city text: 'douala', 'yaounde' or NULL. Inputs are catalog_region_part output.
CREATE OR REPLACE FUNCTION public.catalog_city_area_text(p_country text, p_state text, p_city text) RETURNS text
LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  douala text[] := ARRAY['akwa', 'akwa nord', 'akwa sud', 'deido', 'new deido', 'bonapriso', 'bonanjo', 'bali',
    'makepe', 'missoke', 'bonamoussadi', 'logbaba', 'ndokoti', 'bepanda', 'bonaberi',
    'bassa', 'new bell', 'cite des palmiers', 'yassa', 'japoma', 'ndogpassi', 'logpom',
    'kotto', 'nyalla', 'madagascar'];
  yaounde text[] := ARRAY['bastos', 'mvan', 'biyem assi', 'essos', 'mvog mbi', 'mvog ada', 'mvog atangana mballa',
    'nlongkak', 'etoudi', 'omnisport', 'omnisports', 'emana', 'ngousso', 'mimboman', 'kondengui', 'odza',
    'nsam', 'mvolye', 'melen', 'nkolbisson', 'nkol ewe', 'ekounou', 'elig essono', 'tsinga', 'mokolo',
    'briqueterie', 'damas', 'nkoldongo', 'essomba', 'mendong', 'simbock', 'obili',
    'quartier du lac', 'lac', 'ngola', 'ekele', 'elig belibi', 'mfoundi', 'acacias',
    'ahala', 'olezoa', 'nkol eton', 'centre administratif'];
  ambiguous text[] := ARRAY['centre ville', 'downtown', 'i', 'ii', 'iii', 'iv', 'ive', 'v', 'vi', 'vii'];
  in_douala boolean;
  in_yaounde boolean;
BEGIN
  IF p_country <> 'cm' OR p_city = '' THEN RETURN NULL; END IF;
  IF public.catalog_has_phrase(p_city, 'douala') THEN RETURN 'douala'; END IF;
  IF p_city ~ '^pk ?[0-9]' AND p_state = 'littoral' THEN RETURN 'douala'; END IF;
  IF public.catalog_has_phrase(p_city, 'yaounde') THEN RETURN 'yaounde'; END IF;
  SELECT COALESCE(bool_or(public.catalog_has_phrase(p_city, n)), false) INTO in_douala FROM unnest(douala) n;
  SELECT COALESCE(bool_or(public.catalog_has_phrase(p_city, n)), false) INTO in_yaounde FROM unnest(yaounde) n;
  IF in_douala AND (p_state = 'littoral' OR NOT in_yaounde) THEN
    RETURN CASE WHEN p_state IN ('littoral', '') THEN 'douala' END;
  END IF;
  IF in_yaounde THEN
    RETURN CASE WHEN p_state IN ('centre', '') THEN 'yaounde' END;
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(ambiguous) n WHERE public.catalog_has_phrase(p_city, n)) THEN
    IF p_state = 'littoral' THEN RETURN 'douala'; END IF;
    IF p_state = 'centre' THEN RETURN 'yaounde'; END IF;
  END IF;
  RETURN NULL;
END;
$$;

-- Area of a place: coordinates when they fall within 25 km of a city centre (0,0 is "not set"),
-- otherwise the city text with neighbourhoods mapped to their city.
CREATE OR REPLACE FUNCTION public.catalog_city_area(p_country text, p_state text, p_city text, p_lat float8, p_lng float8)
RETURNS text LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  c text := public.catalog_region_part(p_country, false);
BEGIN
  IF c <> 'cm' THEN RETURN NULL; END IF;
  IF p_lat IS NOT NULL AND p_lng IS NOT NULL AND NOT (p_lat = 0 AND p_lng = 0) THEN
    IF public.catalog_haversine_m(4.0511, 9.7679, p_lat, p_lng) <= 25000 THEN RETURN 'douala'; END IF;
    IF public.catalog_haversine_m(3.8667, 11.5167, p_lat, p_lng) <= 25000 THEN RETURN 'yaounde'; END IF;
  END IF;
  RETURN public.catalog_city_area_text(c, public.catalog_region_part(p_state, false), public.catalog_region_part(p_city, true));
END;
$$;

-- Same city for catalog distance. Inside Douala or Yaoundé the city area decides; elsewhere the
-- old rule: same country, state and normalized city (catalog_region_key equality).
CREATE OR REPLACE FUNCTION public.catalog_same_city(
  o_country text, o_state text, o_city text, o_lat float8, o_lng float8,
  s_country text, s_state text, s_city text, s_lat float8, s_lng float8
) RETURNS boolean LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  oa text := public.catalog_city_area(o_country, o_state, o_city, o_lat, o_lng);
  sa text := public.catalog_city_area(s_country, s_state, s_city, s_lat, s_lng);
  ok text;
BEGIN
  IF oa IS NOT NULL OR sa IS NOT NULL THEN
    IF public.catalog_region_part(o_country, false) <> public.catalog_region_part(s_country, false) THEN RETURN false; END IF;
    RETURN COALESCE(oa IS NOT NULL AND oa = sa, false);
  END IF;
  ok := public.catalog_region_key(o_country, o_state, o_city);
  RETURN COALESCE(ok IS NOT NULL AND ok = public.catalog_region_key(s_country, s_state, s_city), false);
END;
$$;

-- catalog_page: same body as 20261229140000_catalog_store_diversity, with the nearby-store
-- lookup using catalog_same_city. Scans catalog_locations of one country (a few hundred rows).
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

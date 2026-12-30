-- Automatic product preview for the public /for-business page.
-- Returns a bounded, ranked set of live candidates; the backend rechecks availability and diversifies.
SET LOCAL lock_timeout = '5s';

CREATE INDEX IF NOT EXISTS catalog_listings_merchant_preview_idx
  ON public.catalog_listings (country, category_id)
  WHERE sellable = true AND photo_quality >= 90;

CREATE OR REPLACE FUNCTION public.catalog_merchant_preview_candidates(p_args jsonb)
RETURNS SETOF public.catalog_rpc_result LANGUAGE sql STABLE AS $fn$
WITH allowed AS MATERIALIZED (
  SELECT c.id, c.name AS category_name, a.value AS grp
  FROM public.item_categories c
  JOIN jsonb_each_text(p_args -> 'categories') a
    ON a.key = btrim(regexp_replace(translate(lower(coalesce(c.name, '')), 'àáâãäåçèéêëìíîïñòóôõöùúûüýÿ', 'aaaaaaceeeeiiiinooooouuuuyy'), '\s+', ' ', 'g'))
  WHERE c.status = 'active'
),
base AS MATERIALIZED (
  SELECT cl.id, cl.item_id, cl.business_id, cl.country, cl.views, cl.lane,
         b.name AS business_name, btrim(regexp_replace(translate(lower(coalesce(sc.name, '')), 'àáâãäåçèéêëìíîïñòóôõöùúûüýÿ', 'aaaaaaceeeeiiiinooooouuuuyy'), '\s+', ' ', 'g')) AS subcategory_name,
         al.grp AS category_group, al.category_name AS category_name,
         (cl.country = COALESCE(p_args ->> 'country', '')) AS local,
         btrim(regexp_replace(translate(lower(coalesce(i.name, '')), 'àáâãäåçèéêëìíîïñòóôõöùúûüýÿ', 'aaaaaaceeeeiiiinooooouuuuyy'), '\s+', ' ', 'g')) AS item_name,
         im.id AS image_id, im.image_url, im.perceptual_hash, im.content_hash,
         im.active_version, im.validation_warnings,
         COALESCE(ps.width, im.width) AS width,
         COALESCE(ps.height, im.height) AS height,
         ps.washed_out, ps.ai_issues, ps.ai_image_url,
         public.catalog_photo_combined(
           CASE WHEN ps.status = 'scored' THEN ps.score END,
           CASE WHEN ps.ai_image_url = im.image_url THEN ps.ai_content_score END
         ) AS quality,
         b.is_verified
  FROM public.catalog_listings cl
  JOIN allowed al ON al.id = cl.category_id
  JOIN public.business_inventory bi ON bi.id = cl.id
  JOIN public.items i ON i.id = bi.item_id
  JOIN public.item_sub_categories sc ON sc.id = i.item_sub_category_id AND sc.item_category_id = cl.category_id
  JOIN public.business_locations l ON l.id = bi.business_location_id
  JOIN public.addresses ad ON ad.id = l.address_id AND ad.country = cl.country
  JOIN public.businesses b ON b.id = l.business_id
  JOIN LATERAL (
    SELECT x.id, x.image_url, x.perceptual_hash, x.content_hash, x.active_version,
           x.validation_warnings, x.validation_errors, x.width, x.height, x.is_active
    FROM public.item_images x
    WHERE x.item_id = i.id
    ORDER BY (x.image_type::text = 'main') DESC NULLS LAST, COALESCE(x.display_order, 0), x.id
    LIMIT 1
  ) im ON true
  LEFT JOIN public.catalog_photo_scores ps ON ps.image_id = im.id AND ps.image_url = im.image_url
  WHERE cl.country = ANY (ARRAY(
      SELECT DISTINCT country_code::text FROM public.supported_country_states
      WHERE service_status = 'active' AND delivery_enabled = true
    ))
    AND cl.sellable = true
    AND cl.photo_quality >= 90
    AND cl.can_accept_orders = true
    AND bi.is_active = true AND bi.item_variant_id IS NULL
    AND i.is_active = true AND i.status::text = 'active' AND i.moderation_status::text = 'approved'
    AND COALESCE(i.is_used, false) = false
    AND COALESCE(i.export_available, false) = false
    AND l.is_active = true
    AND b.is_storefront_visible = true
    AND b.lifecycle_status::text IN ('active', 'contract_signed')
    AND cl.buyer_price > 0
    AND btrim(regexp_replace(translate(lower(coalesce(i.name || ' ' || sc.name, '')), 'àáâãäåçèéêëìíîïñòóôõöùúûüýÿ', 'aaaaaaceeeeiiiinooooouuuuyy'), '\s+', ' ', 'g')) !~* '(^|[^a-z0-9])(ampoules?|bulbs?|xenon|halogenes?|phares?|pneus?|tyres?|tires?|batteries?|piles|cables?|adaptateurs?|adapters?|chargeurs?|chargers?|vitamines?|vitamins?|supplements?|complements? alimentaires?|comprimes?|gelules?|capsules?|medicaments?|detergents?|savons?|soap|couches|diapers?|spare|repair|reparation|toner|cartouches?)([^a-z0-9]|$)'
    AND NOT (al.grp = 'food' AND btrim(regexp_replace(translate(lower(coalesce(i.name || ' ' || sc.name, '')), 'àáâãäåçèéêëìíîïñòóôõöùúûüýÿ', 'aaaaaaceeeeiiiinooooouuuuyy'), '\s+', ' ', 'g')) ~* '(^|[^a-z0-9])(bath|bain|shampoos?|shampooing|lotions?|parfums?|perfumes?|cosmetiques?|cosmetics?|huile de massage|body oil)([^a-z0-9]|$)')
    AND im.is_active = true
    AND im.image_url ~* '^https?://'
    AND im.image_url !~* '(placeholder|placehold[.]co|no[-_]image|default[-_]image|[.]svg([?].*)?$)'
    AND (im.validation_errors IS NULL OR im.validation_errors IN ('[]'::jsonb, 'null'::jsonb))
    AND btrim(regexp_replace(translate(lower(coalesce(i.name, '')), 'àáâãäåçèéêëìíîïñòóôõöùúûüýÿ', 'aaaaaaceeeeiiiinooooouuuuyy'), '\s+', ' ', 'g')) <> ''
    AND btrim(regexp_replace(translate(lower(coalesce(i.name || ' ' || b.name || ' ' || sc.name, '')), 'àáâãäåçèéêëìíîïñòóôõöùúûüýÿ', 'aaaaaaceeeeiiiinooooouuuuyy'), '\s+', ' ', 'g')) !~* '(^|[^a-z0-9])(tests?|testing|demo|dummy|placeholder|lorem|asdf|deleted|supprime|supprimee|xxx)([^a-z0-9]|$)'
    AND btrim(regexp_replace(translate(lower(coalesce(sc.name, '')), 'àáâãäåçèéêëìíîïñòóôõöùúûüýÿ', 'aaaaaaceeeeiiiinooooouuuuyy'), '\s+', ' ', 'g')) !~* '(^|[^a-z0-9])(services?|spare parts?|pieces detachees|pieces de rechange|reparation|repair|other|others|autre|autres|divers|misc|miscellaneous|lingerie|sous-vetements|underwear|adulte|adult|sexy|sexe)([^a-z0-9]|$)'
    AND btrim(regexp_replace(translate(lower(coalesce(i.name || ' ' || sc.name, '')), 'àáâãäåçèéêëìíîïñòóôõöùúûüýÿ', 'aaaaaaceeeeiiiinooooouuuuyy'), '\s+', ' ', 'g')) !~* '(^|[^a-z0-9])(lingerie|sous-vetements|sous vetements|underwear|culotte|soutien-gorge|soutiens-gorge|string|sexe|sexuel|sexuelle|preservatifs?|condoms?|e-cigarettes?|cigarettes?|tabac|tobacco|vape)([^a-z0-9]|$)'
    AND NOT (
      al.grp = 'food'
      AND regexp_replace(btrim(regexp_replace(translate(lower(coalesce(i.name || ' ' || sc.name, '')), 'àáâãäåçèéêëìíîïñòóôõöùúûüýÿ', 'aaaaaaceeeeiiiinooooouuuuyy'), '\s+', ' ', 'g')), 'non[- ]alcoolise(e)?s?|non[- ]alcoholic', '', 'g')
          ~* '(^|[^a-z0-9])(vins?|wine|wines|biere|bieres|beer|beers|alcool|alcools|alcoolise|alcoolisee|alcoolisees|alcohol|alcoholic|whisky|whiskey|vodka|champagne|rhum|rum|gin|tequila|cognac|liqueur|liqueurs|spirits|merlot|champagne|brut|aperitif|castel|hennessy|prosecco|cidre|saké)([^a-z0-9]|$)'
    )
),
reviewed AS (
  SELECT base.*, rv.status AS review_status, rv.rubric, rv.verdict_action
  FROM base
  LEFT JOIN LATERAL (
    SELECT ar.status::text AS status,
           CASE WHEN EXISTS (
             SELECT 1 FROM jsonb_array_elements(
               CASE WHEN jsonb_typeof(ar.input_snapshot -> 'images') = 'array'
                    THEN ar.input_snapshot -> 'images' ELSE '[]'::jsonb END
             ) s
             WHERE s ->> 'id' = base.image_id::text AND s ->> 'image_url' = base.image_url
           ) THEN ar.rubric END AS rubric,
           CASE WHEN EXISTS (
             SELECT 1 FROM jsonb_array_elements(
               CASE WHEN jsonb_typeof(ar.input_snapshot -> 'images') = 'array'
                    THEN ar.input_snapshot -> 'images' ELSE '[]'::jsonb END
             ) s
             WHERE s ->> 'id' = base.image_id::text AND s ->> 'image_url' = base.image_url
           ) THEN (
             SELECT a ->> 'action'
             FROM jsonb_array_elements(
               CASE WHEN jsonb_typeof(ar.raw_model_response -> 'imageActions') = 'array'
                    THEN ar.raw_model_response -> 'imageActions' ELSE '[]'::jsonb END
             ) a
             WHERE a ->> 'imageId' = base.image_id::text
             LIMIT 1
           ) END AS verdict_action
    FROM public.item_ai_reviews ar
    WHERE ar.item_id = base.item_id AND ar.status::text IN ('approved', 'proposal', 'rejected')
    ORDER BY ar.created_at DESC
    LIMIT 1
  ) rv ON true
  WHERE base.quality >= 90
    AND base.washed_out IS NOT TRUE
),
scored AS (
  SELECT reviewed.*,
    (
      quality
      + CASE verdict_action WHEN 'keep' THEN 12 WHEN 'cleanup' THEN -20 WHEN 'replace_required' THEN -30 ELSE 0 END
      + CASE WHEN rubric ->> 'imagesOk' = 'true' THEN 8 WHEN rubric ->> 'imagesOk' = 'false' THEN -12 ELSE 0 END
      + CASE WHEN active_version::text IN ('enhanced', 'rembg') THEN 5 ELSE 0 END
      + CASE WHEN LEAST(width, height) >= 600 THEN 4 ELSE 0 END
      + CASE WHEN validation_warnings IS NOT NULL AND validation_warnings NOT IN ('[]'::jsonb, 'null'::jsonb) THEN -8 ELSE 0 END
      + CASE WHEN ai_image_url = image_url AND jsonb_typeof(ai_issues -> 'contentScore') = 'number'
             THEN ((ai_issues ->> 'contentScore')::numeric - 90) / 5 ELSE 0 END
      + CASE WHEN char_length(item_name) >= 8 AND item_name ~ ' ' THEN 3 ELSE 0 END
      + CASE WHEN lane = 'food' THEN 6 ELSE 0 END
      + LEAST(ln(1 + GREATEST(COALESCE(views, 0), 0)), 5)
      + CASE WHEN is_verified THEN 2 ELSE 0 END
    )::numeric AS rank_score
  FROM reviewed
  WHERE COALESCE(review_status, '') <> 'rejected'
    AND COALESCE(verdict_action, '') NOT IN ('cleanup', 'replace_required')
    AND COALESCE(rubric ->> 'imagesOk', 'true') <> 'false'
    AND COALESCE(rubric ->> 'titleImageMatch', 'true') <> 'false'
    AND COALESCE(rubric ->> 'appropriate', 'true') <> 'false'
),
per_business AS (
  SELECT scored.*,
         row_number() OVER (
           PARTITION BY local, business_id, category_group
           ORDER BY rank_score DESC, id
         ) AS business_rank
  FROM scored
),
per_group AS (
  SELECT per_business.*,
         row_number() OVER (
           PARTITION BY local, category_group
           ORDER BY business_rank, rank_score DESC, id
         ) AS group_rank
  FROM per_business
  WHERE business_rank <= 2
)
SELECT jsonb_build_object('candidates', COALESCE(jsonb_agg(
  jsonb_build_object(
    'id', id, 'item_id', item_id, 'business_id', business_id,
    'country', ad_country, 'category_group', category_group,
    'image_id', image_id, 'image_url', image_url,
    'name', item_name, 'business_name', business_name, 'subcategory', subcategory_name, 'category', category_name,
    'quality', quality, 'rank_score', rank_score,
    'perceptual_hash', perceptual_hash, 'content_hash', content_hash
  ) ORDER BY local DESC, rank_score DESC, id
), '[]'::jsonb)) AS result
FROM (
  SELECT *, country AS ad_country
  FROM per_group
  WHERE group_rank <= 16
) limited
$fn$;

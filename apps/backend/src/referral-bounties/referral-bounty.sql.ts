/**
 * SQL for referral bounties. Enum columns are compared through ::text so the
 * same statements run against the test fixture.
 */

/** Last 8 digits, so local and international spellings of one number match. */
const phoneKey = (col: string) => `NULLIF(right(regexp_replace(COALESCE(${col}::text, ''), '[^0-9]', '', 'g'), 8), '')`;

const isoCountry = (expr: string) => `(
  SELECT trim(cfg.country_code::text) FROM public.country_onboarding_configs cfg
  WHERE upper(trim(${expr})) = trim(cfg.country_code::text)
     OR upper(trim(${expr})) = ANY (cfg.country_aliases)
  LIMIT 1)`;

const userCountry = (u: string) => `COALESCE(${u}.country, (
  SELECT ad.country::text FROM public.businesses cb
  JOIN public.business_locations cl ON cl.business_id = cb.id AND cl.is_active
  JOIN public.addresses ad ON ad.id = cl.address_id
  WHERE cb.user_id = ${u}.id ORDER BY cl.is_primary DESC LIMIT 1), (
  SELECT ad.country::text FROM public.businesses cb
  JOIN public.business_addresses ba ON ba.business_id = cb.id
  JOIN public.addresses ad ON ad.id = ba.address_id AND ad.status::text = 'active'
  WHERE cb.user_id = ${u}.id ORDER BY ad.is_primary DESC LIMIT 1), (
  SELECT ad.country::text FROM public.agents ca
  JOIN public.agent_addresses aa ON aa.agent_id = ca.id
  JOIN public.addresses ad ON ad.id = aa.address_id AND ad.status::text = 'active'
  WHERE ca.user_id = ${u}.id ORDER BY ad.is_primary DESC LIMIT 1))`;

const userPhones = (u: string) => `ARRAY(
  SELECT k FROM (
    SELECT ${phoneKey(`${u}.phone_number`)} AS k
    UNION SELECT ${phoneKey('p.phone_e164')} FROM public.user_mobile_payment_phones p WHERE p.user_id = ${u}.id
    UNION SELECT ${phoneKey('l.phone')} FROM public.businesses pb
      JOIN public.business_locations l ON l.business_id = pb.id WHERE pb.user_id = ${u}.id
    UNION SELECT ${phoneKey('lp.phone_e164')} FROM public.businesses pb
      JOIN public.business_locations l ON l.business_id = pb.id
      JOIN public.user_mobile_payment_phones lp ON lp.id = l.mobile_payment_phone_id
      WHERE pb.user_id = ${u}.id
  ) phones WHERE length(k) >= 8)`;

const userActive = (u: string) => `(${u}.account_status::text = 'active' AND ${u}.deleted_at IS NULL)`;

export const CAMPAIGN_COLUMNS = `id, name, country_code, timezone, personas, currency::text AS currency,
  bounty_amount, budget_amount, committed_amount, min_items, max_bounties_per_referrer,
  whatsapp_enabled, starts_at, ends_at, status, end_reason,
  push_title_en, push_body_en, push_title_fr, push_body_fr,
  business_push_title_en, business_push_body_en, business_push_title_fr, business_push_body_fr,
  launched_at, announced_at, ended_at, created_at`;

export const GET_CAMPAIGN = `SELECT ${CAMPAIGN_COLUMNS} FROM public.referral_bounty_campaigns WHERE id = $1`;
export const LOCK_CAMPAIGN = `${GET_CAMPAIGN} FOR UPDATE`;
/** Taken before LOCK_CAMPAIGN so review and reserve share one lock order. */
export const LOCK_RESERVE = `SELECT pg_advisory_xact_lock(hashtext('referral-bounty-reserve'))`;

/**
 * One referrer identity per user. Signup attribution prefers an active agent
 * persona over the business persona, so eligibility mirrors that.
 */
const REFERRERS = `
  SELECT u.id AS user_id, u.first_name, u.preferred_language,
    CASE WHEN a.id IS NOT NULL THEN 'agent' ELSE 'business' END AS persona,
    COALESCE(NULLIF(u.referral_code, ''), NULLIF(a.agent_code, ''), NULLIF(b.business_code, '')) AS code,
    ${isoCountry(userCountry('u'))} AS country_code
  FROM public.users u
  LEFT JOIN public.agents a ON a.user_id = u.id AND a.status = 'active'
  LEFT JOIN public.businesses b ON b.user_id = u.id AND b.lifecycle_status::text <> 'suspended' AND NOT b.is_admin
  WHERE ${userActive('u')} AND (a.id IS NOT NULL OR b.id IS NOT NULL)`;

/** $1 country, $2 personas. */
const AUDIENCE = `SELECT * FROM (${REFERRERS}) ref
  WHERE ref.country_code = $1 AND ref.persona = ANY ($2::text[]) AND ref.code IS NOT NULL`;

export const COUNT_AUDIENCE = `SELECT persona, count(*)::int AS n FROM (${AUDIENCE}) x GROUP BY persona`;

export const PENDING_AUDIENCE = `${AUDIENCE}
    AND NOT EXISTS (SELECT 1 FROM public.referral_bounty_notifications n
                    WHERE n.campaign_id = $3 AND n.user_id = ref.user_id)
  ORDER BY ref.user_id LIMIT $4`;

export const REFERRER_PROFILE = `${REFERRERS} AND u.id = $1`;

/** Only a verified number owned by the user. */
export const PAYOUT_PHONE = `
  SELECT p.phone_e164 FROM public.user_mobile_payment_phones p
  LEFT JOIN public.agents a ON a.user_id = p.user_id
  WHERE p.user_id = $1 AND p.is_verified
  ORDER BY (p.id IS NOT DISTINCT FROM a.mobile_payment_phone_id) DESC,
    EXISTS (SELECT 1 FROM public.business_locations l WHERE l.mobile_payment_phone_id = p.id) DESC,
    p.is_default DESC, p.verified_at DESC NULLS LAST
  LIMIT 1`;

const delegateOf = (user: string, owner: string) => `EXISTS (
  SELECT 1 FROM public.location_delegations ld
  JOIN public.business_locations dl ON dl.id = ld.business_location_id
  JOIN public.businesses db ON db.id = dl.business_id
  WHERE ld.user_id = ${user} AND db.user_id = ${owner} AND ld.status::text = 'active')`;

const FACT_COLUMNS = `SELECT b.id AS business_id, b.name AS business_name, b.user_id AS owner_user_id,
      b.created_at, b.referral_applied_at,
      CASE WHEN a.id IS NOT NULL THEN 'agent' ELSE 'business' END AS referrer_persona,
      a.id AS agent_id, rb.id AS referrer_business_id, r.id AS referrer_user_id,
      o.phone_number::text AS owner_phone,
      (${userActive('o')} AND NOT b.is_admin) AS owner_active,
      (${userActive('r')} AND CASE WHEN a.id IS NOT NULL THEN a.status = 'active'
        ELSE rb.lifecycle_status::text <> 'suspended' AND NOT rb.is_admin END) AS referrer_active,
      ${isoCountry(userCountry('o'))} AS country_code,
      ${isoCountry(userCountry('r'))} AS referrer_country_code,
      -- businesses.is_verified is deliberately not read: on Mobile Money it means an approved ID.
      b.lifecycle_status::text AS lifecycle_status,
      -- Lifecycle only leaves 'created' once a valid contract is signed.
      (b.lifecycle_status::text IN ('contract_signed', 'active')) AS contract_signed,
      (SELECT count(*)::int FROM public.items i
        WHERE i.business_id = b.id AND i.status::text = 'active' AND i.is_active
          AND i.moderation_status::text = 'approved'
          AND EXISTS (SELECT 1 FROM public.item_images im
                      WHERE im.item_id = i.id AND COALESCE(im.is_active, true)
                        AND im.status::text <> 'archived' AND COALESCE(im.image_url, '') <> '')
      ) AS approved_items,
      rv.status AS review_status, rv.rejection_reason AS review_reason,
      rv.rejection_codes AS review_codes, rv.rejection_note AS review_note, rv.reviewed_at,
      ${userPhones('o')} AS owner_phones,
      ${userPhones('r')} AS referrer_phones,
      (${delegateOf('r.id', 'o.id')} OR ${delegateOf('o.id', 'r.id')}) AS linked_accounts`;

const FACT_JOINS = `FROM public.businesses b
    JOIN public.users o ON o.id = b.user_id
    LEFT JOIN public.agents a ON a.id = b.referred_by_agent_id
    LEFT JOIN public.businesses rb ON rb.id = b.referred_by_business_id AND b.referred_by_agent_id IS NULL
    JOIN public.users r ON r.id = COALESCE(a.user_id, rb.user_id)`;

/**
 * $1 window start, $2 window end, $3 referrer user or null, $4 business or null,
 * $5 only approved, unpaid candidates, $6 limit, $7 campaign.
 */
export const REFERRAL_FACTS = `
  SELECT f.*, EXISTS (
    SELECT 1 FROM public.referral_bounties d
    WHERE d.identity_phones && f.owner_phones AND d.business_id <> f.business_id
  ) AS duplicate_identity
  FROM (
    ${FACT_COLUMNS}
    ${FACT_JOINS}
    LEFT JOIN public.referral_bounty_reviews rv ON rv.campaign_id = $7::uuid AND rv.business_id = b.id
    WHERE (b.referred_by_agent_id IS NOT NULL OR b.referred_by_business_id IS NOT NULL)
      AND b.created_at >= $1 AND b.created_at <= $2
      AND ($3::uuid IS NULL
           OR b.referred_by_agent_id = (SELECT fa.id FROM public.agents fa WHERE fa.user_id = $3::uuid)
           OR b.referred_by_business_id = (SELECT fb.id FROM public.businesses fb WHERE fb.user_id = $3::uuid))
      AND ($4::uuid IS NULL OR b.id = $4::uuid)
      AND (NOT $5::boolean OR (b.lifecycle_status::text = 'active' AND rv.status = 'approved'
           AND NOT EXISTS (SELECT 1 FROM public.referral_bounties x WHERE x.business_id = b.id)))
    ORDER BY b.created_at, b.id
    LIMIT $6
  ) f
  ORDER BY f.created_at, f.business_id`;

export const BOUNTY_COLUMNS = `id, campaign_id, business_id, referrer_user_id, referrer_persona, referrer_business_id,
  amount, currency::text AS currency, status, idempotency_key, account_id, payout_phone_e164,
  mobile_payment_transaction_id, payout_note, attempts, qualified_at, payout_started_at, settled_at`;

/** Businesses attributed to user $1, through either persona. */
const MY_REFERRALS = `
  SELECT mb.id, mb.created_at, mb.referral_applied_at, 'agent'::text AS persona
  FROM public.agents ma JOIN public.businesses mb ON mb.referred_by_agent_id = ma.id
  WHERE ma.user_id = $1::uuid
  UNION ALL
  SELECT mb.id, mb.created_at, mb.referral_applied_at, 'business'::text
  FROM public.businesses mr JOIN public.businesses mb ON mb.referred_by_business_id = mr.id
  WHERE mr.user_id = $1::uuid AND mb.referred_by_agent_id IS NULL`;

/** An early stop or an exhausted budget closes the window before ends_at. */
const EFFECTIVE_END = 'LEAST(c.ends_at, COALESCE(c.ended_at, c.ends_at))';
const IS_OVER = `(c.status = 'ended' OR (c.status = 'launched' AND c.ends_at < now()))`;

/**
 * Each unpaid referral of the caller, matched to at most one ended campaign.
 * $1 user, $2 current country or null, $3 current persona or null.
 * A campaign counts when the user was notified of it or is eligible for it today.
 */
const HISTORY_PAIRS = `
  WITH mine AS (${MY_REFERRALS}),
  past AS (
    SELECT c.id, c.personas, c.starts_at, ${EFFECTIVE_END} AS closed_at, (n.user_id IS NOT NULL) AS notified
    FROM public.referral_bounty_campaigns c
    LEFT JOIN public.referral_bounty_notifications n ON n.campaign_id = c.id AND n.user_id = $1::uuid
    WHERE ${IS_OVER} AND ${EFFECTIVE_END} > c.starts_at
      AND (n.user_id IS NOT NULL OR (c.country_code = $2::text AND $3::text = ANY (c.personas)))
  ),
  pairs AS (
    SELECT DISTINCT ON (m.id) p.id AS campaign_id, m.id AS business_id, m.created_at
    FROM mine m
    JOIN past p ON m.created_at >= p.starts_at AND m.created_at <= p.closed_at
      AND (m.referral_applied_at IS NULL OR (m.referral_applied_at >= p.starts_at AND m.referral_applied_at <= p.closed_at))
      AND m.persona = ANY (p.personas)
    WHERE NOT EXISTS (SELECT 1 FROM public.referral_bounties x WHERE x.business_id = m.id)
    ORDER BY m.id,
      EXISTS (SELECT 1 FROM public.referral_bounty_reviews y WHERE y.campaign_id = p.id AND y.business_id = m.id) DESC,
      p.notified DESC, p.starts_at DESC, p.id
  )`;

const PREFIXED_CAMPAIGN_COLUMNS = CAMPAIGN_COLUMNS.replace(/(^|,\s*)(\w+)/g, '$1c.$2');

/** $1–$3 as HISTORY_PAIRS, $4 limit, $5 offset. */
export const HISTORY_CAMPAIGNS = `${HISTORY_PAIRS}
  SELECT ${PREFIXED_CAMPAIGN_COLUMNS}, ${EFFECTIVE_END} AS closed_at
  FROM public.referral_bounty_campaigns c
  WHERE c.id IN (
    SELECT x.campaign_id FROM public.referral_bounties x WHERE x.referrer_user_id = $1::uuid
    UNION SELECT campaign_id FROM pairs)
    AND ${IS_OVER}
  ORDER BY c.starts_at DESC, c.id DESC
  LIMIT $4 OFFSET $5`;

/** $1 user, $2 campaign ids. */
export const HISTORY_BOUNTIES = `
  SELECT x.id, x.campaign_id, x.business_id, x.referrer_user_id, x.referrer_persona, x.amount,
    x.currency::text AS currency, x.status, x.payout_note, x.payout_phone_e164, x.attempts, x.settled_at,
    b.name AS business_name, b.created_at AS business_created_at
  FROM public.referral_bounties x JOIN public.businesses b ON b.id = x.business_id
  WHERE x.referrer_user_id = $1::uuid AND x.campaign_id = ANY ($2::uuid[])
  ORDER BY b.created_at DESC, x.id`;

/** Unpaid referrals across campaigns in one statement. $1–$3 as HISTORY_PAIRS, $4 campaign ids, $5 cap per campaign. */
export const HISTORY_FACTS = `${HISTORY_PAIRS},
  ranked AS (
    SELECT campaign_id, business_id,
      row_number() OVER (PARTITION BY campaign_id ORDER BY created_at DESC, business_id) AS rn
    FROM pairs WHERE campaign_id = ANY ($4::uuid[])
  )
  SELECT f.*, EXISTS (
    SELECT 1 FROM public.referral_bounties d
    WHERE d.identity_phones && f.owner_phones AND d.business_id <> f.business_id
  ) AS duplicate_identity
  FROM (
    ${FACT_COLUMNS},
      hp.campaign_id
    ${FACT_JOINS}
    JOIN ranked hp ON hp.business_id = b.id AND hp.rn <= $5
    LEFT JOIN public.referral_bounty_reviews rv ON rv.campaign_id = hp.campaign_id AND rv.business_id = b.id
    WHERE r.id = $1::uuid
  ) f
  ORDER BY f.created_at DESC, f.business_id`;

/** Everything the admin review panel shows about one referral. $1 campaign, $2 business, $3 referrer user. */
export const REVIEW_BUSINESS = `
  SELECT b.main_interest::text AS main_interest, b.is_storefront_visible,
    loc.id AS location_id, loc.logo_url, COALESCE(loc.is_restaurant, false) AS is_restaurant, loc.cuisine_label,
    COALESCE(loc.city, fb.city) AS city,
    COALESCE(loc.country, fb.country) AS country,
    COALESCE(NULLIF(trim(b.referral_code_used), ''), NULLIF(r.referral_code, ''),
      NULLIF(a.agent_code, ''), NULLIF(rb.business_code, '')) AS referral_code,
    COALESCE(NULLIF(trim(concat_ws(' ', r.first_name, r.last_name)), ''), rb.name, '') AS referrer_name,
    rb.name AS referrer_business_name,
    COALESCE((SELECT max(k.signed_at) FROM public.business_contracts k
      WHERE k.business_id = b.id AND k.status::text = 'signed' AND k.invalidated_at IS NULL),
      b.merchant_agreement_accepted_at) AS contract_signed_at,
    (SELECT count(*)::int FROM public.items i WHERE i.business_id = b.id AND i.status::text = 'active') AS total_items,
    ARRAY(
      SELECT cat.name FROM public.items i
      JOIN public.item_sub_categories sc ON sc.id = i.item_sub_category_id
      JOIN public.item_categories cat ON cat.id = sc.item_category_id
      WHERE i.business_id = b.id AND i.status::text = 'active'
      GROUP BY cat.id, cat.name ORDER BY count(*) DESC, cat.name LIMIT 3
    ) AS categories,
    NULLIF(trim(concat_ws(' ', adm.first_name, adm.last_name)), '') AS reviewer_name
  FROM public.businesses b
  JOIN public.users r ON r.id = $3::uuid
  LEFT JOIN public.agents a ON a.id = b.referred_by_agent_id
  LEFT JOIN public.businesses rb ON rb.id = b.referred_by_business_id AND b.referred_by_agent_id IS NULL
  LEFT JOIN public.referral_bounty_reviews rv ON rv.campaign_id = $1::uuid AND rv.business_id = b.id
  LEFT JOIN public.users adm ON adm.id = rv.reviewed_by_user_id
  LEFT JOIN LATERAL (
    SELECT l.id, l.logo_url, l.is_restaurant, l.cuisine_label, ad.city::text AS city, ad.country::text AS country
    FROM public.business_locations l LEFT JOIN public.addresses ad ON ad.id = l.address_id
    WHERE l.business_id = b.id
    ORDER BY l.is_active DESC NULLS LAST, l.is_primary DESC NULLS LAST, l.created_at, l.id LIMIT 1
  ) loc ON true
  LEFT JOIN LATERAL (
    SELECT ad.city::text AS city, ad.country::text AS country
    FROM public.business_addresses ba JOIN public.addresses ad ON ad.id = ba.address_id
    WHERE ba.business_id = b.id AND ad.status::text = 'active'
    ORDER BY ad.is_primary DESC NULLS LAST, ad.id LIMIT 1
  ) fb ON loc.city IS NULL
  WHERE b.id = $2::uuid`;

/**
 * One page of a business's items with one priced listing and every live photo.
 * image_url is the full-size photo clients see (display_url is the 400px thumbnail).
 * $1 business, $2 limit, $3 offset.
 */
export const REVIEW_ITEMS = `
  WITH page AS (
    SELECT i.id, i.name, i.price, i.currency::text AS currency, i.is_active,
      i.moderation_status::text AS moderation_status, i.created_at
    FROM public.items i
    WHERE i.business_id = $1::uuid AND i.status::text = 'active'
    ORDER BY i.created_at, i.id
    LIMIT $2 OFFSET $3
  ),
  fallback AS (
    SELECT l.commission_pricing_mode, public.rendasua_item_commission_bps($1::uuid) AS bps
    FROM (SELECT 1) one
    LEFT JOIN LATERAL (
      SELECT x.commission_pricing_mode FROM public.business_locations x
      WHERE x.business_id = $1::uuid
      ORDER BY x.is_active DESC NULLS LAST, x.is_primary DESC NULLS LAST, x.created_at, x.id LIMIT 1
    ) l ON true
  )
  SELECT p.id, p.name, p.currency, p.is_active, p.moderation_status,
    COALESCE(inv.selling_price, p.price) AS selling_price,
    inv.legacy_client_price, inv.legacy_commission_bps,
    CASE WHEN inv.id IS NULL THEN fallback.commission_pricing_mode ELSE inv.commission_pricing_mode END AS commission_pricing_mode,
    CASE WHEN inv.id IS NULL THEN fallback.bps ELSE inv.bps END AS commission_bps,
    COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', im.id, 'url', im.image_url,
        'uploadedUrl', CASE WHEN im.active_version::text IN ('enhanced', 'rembg')
          AND im.original_image_url <> im.image_url THEN NULLIF(im.original_image_url, '') END
      ) ORDER BY (im.image_type::text = 'main') DESC, im.display_order NULLS LAST, im.created_at, im.id)
      FROM public.item_images im
      WHERE im.item_id = p.id AND COALESCE(im.is_active, true)
        AND im.status::text <> 'archived' AND COALESCE(im.image_url, '') <> ''
    ), '[]'::jsonb) AS images
  FROM page p
  CROSS JOIN fallback
  LEFT JOIN LATERAL (
    SELECT bi.id, bi.selling_price, bi.legacy_client_price, bi.legacy_commission_bps,
      l.commission_pricing_mode, public.business_inventory_commission_bps(bi) AS bps
    FROM public.business_inventory bi
    JOIN public.business_locations l ON l.id = bi.business_location_id
    WHERE bi.item_id = p.id
    ORDER BY bi.is_active DESC NULLS LAST, l.is_active DESC NULLS LAST, l.is_primary DESC NULLS LAST,
      bi.selling_price, bi.id
    LIMIT 1
  ) inv ON true
  ORDER BY p.created_at, p.id`;

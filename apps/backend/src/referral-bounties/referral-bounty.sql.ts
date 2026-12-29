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
  requires_admin_review, whatsapp_enabled, starts_at, ends_at, status, end_reason,
  push_title_en, push_body_en, push_title_fr, push_body_fr,
  business_push_title_en, business_push_body_en, business_push_title_fr, business_push_body_fr,
  launched_at, announced_at, ended_at, created_at`;

export const GET_CAMPAIGN = `SELECT ${CAMPAIGN_COLUMNS} FROM public.referral_bounty_campaigns WHERE id = $1`;
export const LOCK_CAMPAIGN = `${GET_CAMPAIGN} FOR UPDATE`;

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

/**
 * $1 window start, $2 window end, $3 id document names, $4 referrer user or null,
 * $5 business or null, $6 only platform-approved candidates, $7 limit.
 */
export const REFERRAL_FACTS = `
  SELECT f.*, EXISTS (
    SELECT 1 FROM public.referral_bounties d
    WHERE d.identity_phones && f.owner_phones AND d.business_id <> f.business_id
  ) AS duplicate_identity
  FROM (
    SELECT b.id AS business_id, b.name AS business_name, b.user_id AS owner_user_id,
      b.created_at, b.referral_applied_at,
      CASE WHEN a.id IS NOT NULL THEN 'agent' ELSE 'business' END AS referrer_persona,
      a.id AS agent_id, rb.id AS referrer_business_id, r.id AS referrer_user_id,
      o.phone_number::text AS owner_phone,
      (${userActive('o')} AND NOT b.is_admin) AS owner_active,
      (${userActive('r')} AND CASE WHEN a.id IS NOT NULL THEN a.status = 'active'
        ELSE rb.lifecycle_status::text <> 'suspended' AND NOT rb.is_admin END) AS referrer_active,
      ${isoCountry(userCountry('o'))} AS country_code,
      ${isoCountry(userCountry('r'))} AS referrer_country_code,
      b.lifecycle_status::text AS lifecycle_status, b.is_verified,
      -- Lifecycle only leaves 'created' once a valid contract is signed.
      (b.lifecycle_status::text IN ('contract_signed', 'active')) AS contract_signed,
      EXISTS (SELECT 1 FROM public.user_uploads up JOIN public.document_types dt ON dt.id = up.document_type_id
              WHERE up.user_id = o.id AND dt.name = ANY ($3::text[])
                AND (up.is_approved OR COALESCE(trim(up.note), '') = '')) AS id_uploaded,
      EXISTS (SELECT 1 FROM public.user_uploads up JOIN public.document_types dt ON dt.id = up.document_type_id
              WHERE up.user_id = o.id AND dt.name = ANY ($3::text[]) AND up.is_approved) AS id_approved,
      (SELECT count(*)::int FROM public.items i
        WHERE i.business_id = b.id AND i.status::text = 'active' AND i.is_active
          AND i.moderation_status::text = 'approved'
          AND EXISTS (SELECT 1 FROM public.item_images im
                      WHERE im.item_id = i.id AND COALESCE(im.is_active, true)
                        AND im.status::text <> 'archived' AND COALESCE(im.image_url, '') <> '')
      ) AS approved_items,
      rv.status AS review_status, rv.rejection_reason AS review_reason,
      ${userPhones('o')} AS owner_phones,
      ${userPhones('r')} AS referrer_phones,
      (${delegateOf('r.id', 'o.id')} OR ${delegateOf('o.id', 'r.id')}) AS linked_accounts
    FROM public.businesses b
    JOIN public.users o ON o.id = b.user_id
    LEFT JOIN public.agents a ON a.id = b.referred_by_agent_id
    LEFT JOIN public.businesses rb ON rb.id = b.referred_by_business_id AND b.referred_by_agent_id IS NULL
    JOIN public.users r ON r.id = COALESCE(a.user_id, rb.user_id)
    LEFT JOIN public.business_referral_reviews rv ON rv.business_id = b.id
    WHERE (b.referred_by_agent_id IS NOT NULL OR b.referred_by_business_id IS NOT NULL)
      AND b.created_at >= $1 AND b.created_at <= $2
      AND ($4::uuid IS NULL
           OR b.referred_by_agent_id = (SELECT fa.id FROM public.agents fa WHERE fa.user_id = $4::uuid)
           OR b.referred_by_business_id = (SELECT fb.id FROM public.businesses fb WHERE fb.user_id = $4::uuid))
      AND ($5::uuid IS NULL OR b.id = $5::uuid)
      AND (NOT $6::boolean OR (b.lifecycle_status::text = 'active' AND b.is_verified
           AND NOT EXISTS (SELECT 1 FROM public.referral_bounties x WHERE x.business_id = b.id)))
    ORDER BY b.created_at, b.id
    LIMIT $7
  ) f
  ORDER BY f.created_at, f.business_id`;

export const BOUNTY_COLUMNS = `id, campaign_id, business_id, referrer_user_id, referrer_persona, referrer_business_id,
  amount, currency::text AS currency, status, idempotency_key, account_id, payout_phone_e164,
  mobile_payment_transaction_id, payout_note, attempts, qualified_at, payout_started_at, settled_at`;

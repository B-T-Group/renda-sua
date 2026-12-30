import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { DatabaseService, type DatabaseQuery } from '../database/database.service';
import { MobilePaymentsService } from '../mobile-payments/mobile-payments.service';
import { listingBuyerPrice, merchantUnitPriceFromListed, normalizeCommissionPricingMode } from '../order-pricing/order-pricing.util';
import { ReferralBountyEngine, loadFacts, type BountyRow } from './referral-bounty.engine';
import { ReferralBountyNotifier, type ReferrerProfile } from './referral-bounty.notifier';
import {
  DEFAULT_PUSH_COPY,
  PAYOUT_MARKETS,
  REVIEW_ITEMS_PAGE,
  bountyLocale,
  normalizeRejectionCodes,
  rejectionOf,
  rejectionText,
  reviewItemsOffset,
  HISTORY_REFERRALS_PER_CAMPAIGN,
  evaluateReferral,
  historyOutcome,
  historyPage,
  historyPayoutStatus,
  isCampaignOpen,
  maskPhone,
  validateCampaignInput,
  type BountyPersona,
  type CampaignInput,
  type CampaignRow,
  type ReferralFacts,
} from './referral-bounty.policy';
import { BOUNTY_COLUMNS, CAMPAIGN_COLUMNS, COUNT_AUDIENCE, GET_CAMPAIGN, HISTORY_BOUNTIES, HISTORY_CAMPAIGNS, HISTORY_FACTS, LOCK_CAMPAIGN, LOCK_RESERVE, PAYOUT_PHONE, REFERRER_PROFILE, REVIEW_BUSINESS, REVIEW_ITEMS } from './referral-bounty.sql';

type HistoryCampaign = CampaignRow & { closed_at: Date | string };
type HistoryBounty = Pick<BountyRow, 'id' | 'campaign_id' | 'business_id' | 'referrer_user_id' | 'referrer_persona' | 'amount' | 'currency' | 'status' | 'payout_note' | 'payout_phone_e164' | 'attempts' | 'settled_at'> & {
  business_name: string;
  business_created_at: Date | string;
};

type ReviewBusiness = {
  main_interest: string | null;
  is_storefront_visible: boolean | null;
  location_id: string | null;
  logo_url: string | null;
  is_restaurant: boolean;
  cuisine_label: string | null;
  city: string | null;
  country: string | null;
  referral_code: string | null;
  referrer_name: string;
  referrer_business_name: string | null;
  contract_signed_at: Date | string | null;
  total_items: number;
  categories: string[];
  reviewer_name: string | null;
};
type ReviewItem = {
  id: string;
  name: string;
  currency: string | null;
  is_active: boolean | null;
  moderation_status: string | null;
  selling_price: string | number | null;
  legacy_client_price: string | number | null;
  legacy_commission_bps: number | null;
  commission_pricing_mode: string | null;
  commission_bps: number | null;
  images: Array<{ id: string; url: string; uploadedUrl: string | null }>;
};

const LIVE_CAMPAIGNS = `SELECT ${CAMPAIGN_COLUMNS} FROM public.referral_bounty_campaigns
       WHERE status = 'launched' AND starts_at <= now() AND ends_at >= now()`;

function liveFor(live: CampaignRow[], p: ReferrerProfile | null) {
  const c = p?.code ? live.find((x) => x.country_code === p.country_code && x.personas.includes(p.persona)) : undefined;
  return c && p ? { ...terms(c), persona: p.persona, referralCode: p.code } : null;
}

const iso = (t: Date | string | null) => (t ? new Date(t).toISOString() : null);

function publicState(c: CampaignRow, now = new Date()) {
  if (c.status === 'ended') return { state: 'ended', endReason: c.end_reason };
  if (c.status === 'draft') return { state: 'draft', endReason: null };
  if (now.getTime() > new Date(c.ends_at).getTime()) return { state: 'ended', endReason: 'expired' };
  return { state: isCampaignOpen(c, now) ? 'live' : 'scheduled', endReason: null };
}

function terms(c: CampaignRow) {
  return {
    id: c.id,
    countryCode: c.country_code,
    timezone: c.timezone,
    currency: c.currency,
    amount: Number(c.bounty_amount),
    minItems: c.min_items,
    maxPerReferrer: c.max_bounties_per_referrer,
    startsAt: iso(c.starts_at),
    endsAt: iso(c.ends_at),
    ...publicState(c),
  };
}

function adminView(c: CampaignRow) {
  return {
    ...terms(c),
    name: c.name,
    status: c.status,
    personas: c.personas,
    budget: Number(c.budget_amount),
    committed: Number(c.committed_amount),
    whatsappEnabled: c.whatsapp_enabled,
    pushTitleEn: c.push_title_en,
    pushBodyEn: c.push_body_en,
    pushTitleFr: c.push_title_fr,
    pushBodyFr: c.push_body_fr,
    businessPushTitleEn: c.business_push_title_en,
    businessPushBodyEn: c.business_push_body_en,
    businessPushTitleFr: c.business_push_title_fr,
    businessPushBodyFr: c.business_push_body_fr,
    launchedAt: iso(c.launched_at),
    announcedAt: iso(c.announced_at),
    endedAt: iso(c.ended_at),
  };
}

const WRITABLE = `name, country_code, timezone, personas, currency, bounty_amount, budget_amount, min_items,
  max_bounties_per_referrer, whatsapp_enabled, starts_at, ends_at,
  push_title_en, push_body_en, push_title_fr, push_body_fr,
  business_push_title_en, business_push_body_en, business_push_title_fr, business_push_body_fr`;

@Injectable()
export class ReferralBountyService {
  private readonly logger = new Logger(ReferralBountyService.name);

  constructor(
    private readonly db: DatabaseService,
    private readonly engine: ReferralBountyEngine,
    private readonly notifier: ReferralBountyNotifier,
    private readonly mobilePayments: MobilePaymentsService
  ) {}

  private query = <T extends Record<string, any>>(t: string, p?: unknown[]) => this.db.query<T>(t, p);

  // ---------- admin ----------

  private async markets() {
    const rows = await this.db.query<{ code: string; name: string; currency: string; timezone: string | null }>(
      `SELECT trim(country_code::text) AS code, country_name AS name, default_currency AS currency, timezone
       FROM public.country_onboarding_configs
       WHERE payment_rail = 'mobile_money' AND launch_status = 'live'
       ORDER BY country_name`
    );
    const out: Array<{ code: string; name: string; currency: string; timezone: string }> = [];
    for (const m of rows) {
      if (PAYOUT_MARKETS[m.code] !== m.currency) continue;
      const provider = await this.mobilePayments.getProviderForCountry(m.code);
      if ((provider === 'fedapay') !== (m.currency === 'XOF')) continue;
      out.push({ ...m, timezone: m.timezone || 'UTC' });
    }
    return out;
  }

  async setup() {
    return { markets: await this.markets(), defaults: DEFAULT_PUSH_COPY };
  }

  async audience(countryCode: string, personas: BountyPersona[]) {
    const rows = await this.db.query<{ persona: BountyPersona; n: number }>(COUNT_AUDIENCE, [countryCode, personas]);
    const count = (p: BountyPersona) => rows.find((r) => r.persona === p)?.n ?? 0;
    return { agents: count('agent'), businesses: count('business'), total: count('agent') + count('business') };
  }

  async list() {
    const rows = await this.db.query<CampaignRow>(
      `SELECT ${CAMPAIGN_COLUMNS} FROM public.referral_bounty_campaigns ORDER BY created_at DESC LIMIT 100`
    );
    return rows.map(adminView);
  }

  private async get(id: string): Promise<CampaignRow> {
    const [c] = await this.db.query<CampaignRow>(GET_CAMPAIGN, [id]);
    if (!c) throw new NotFoundException('Campaign not found');
    return c;
  }

  private async values(i: CampaignInput): Promise<unknown[]> {
    const error = validateCampaignInput(i, new Date());
    if (error) throw new BadRequestException(error);
    const market = (await this.markets()).find((m) => m.code === i.countryCode);
    if (!market) throw new BadRequestException('This market has no Mobile Money payouts');
    return [
      i.name.trim(), market.code, market.timezone, [...new Set(i.personas)], market.currency,
      i.bountyAmount, i.budgetAmount, i.minItems, i.maxBountiesPerReferrer ?? null,
      i.whatsappEnabled, i.startsAt, i.endsAt,
      ...[i.pushTitleEn, i.pushBodyEn, i.pushTitleFr, i.pushBodyFr,
        i.businessPushTitleEn, i.businessPushBodyEn, i.businessPushTitleFr, i.businessPushBodyFr].map((t) => t.trim()),
    ];
  }

  async create(input: CampaignInput, actorId: string) {
    const v = await this.values(input);
    const [c] = await this.db.query<CampaignRow>(
      `INSERT INTO public.referral_bounty_campaigns (${WRITABLE}, created_by)
       VALUES (${[...v, actorId].map((_, k) => `$${k + 1}`).join(', ')}) RETURNING ${CAMPAIGN_COLUMNS}`,
      [...v, actorId]
    );
    return adminView(c);
  }

  /** Terms are frozen once launched. */
  async update(id: string, input: CampaignInput) {
    const v = await this.values(input);
    const set = WRITABLE.split(',').map((col, k) => `${col.trim()} = $${k + 1}`).join(', ');
    const [c] = await this.db.query<CampaignRow>(
      `UPDATE public.referral_bounty_campaigns SET ${set}, updated_at = now()
       WHERE id = $${v.length + 1} AND status = 'draft' RETURNING ${CAMPAIGN_COLUMNS}`,
      [...v, id]
    );
    if (!c) throw new ConflictException('Only draft campaigns can be edited');
    return adminView(c);
  }

  async remove(id: string) {
    const rows = await this.db.query(
      `DELETE FROM public.referral_bounty_campaigns WHERE id = $1 AND status = 'draft' RETURNING id`,
      [id]
    );
    if (!rows.length) throw new ConflictException('Only draft campaigns can be deleted');
    return { deleted: true };
  }

  async launch(id: string, actorId: string) {
    const draft = await this.get(id);
    if (draft.status !== 'draft') throw new ConflictException('Campaign was already launched');
    if (new Date(draft.ends_at).getTime() <= Date.now()) throw new BadRequestException('End must be in the future');
    if (!(await this.markets()).some((m) => m.code === draft.country_code)) {
      throw new BadRequestException('This market has no Mobile Money payouts');
    }
    const hq = await this.db.query(
      `SELECT 1 FROM public.accounts a JOIN public.users u ON u.id = a.user_id
       WHERE u.email = 'hq@rendasua.com' AND a.currency::text = $1 AND a.business_location_id IS NULL`,
      [draft.currency]
    );
    if (!hq.length) throw new BadRequestException(`No Rendasua HQ wallet exists in ${draft.currency}`);
    let c: CampaignRow | undefined;
    try {
      // Never retroactive: referrals made before launch do not count.
      [c] = await this.db.query<CampaignRow>(
        `UPDATE public.referral_bounty_campaigns
         SET status = 'launched', launched_at = now(), launched_by = $2,
             starts_at = GREATEST(starts_at, now()), updated_at = now()
         WHERE id = $1 AND status = 'draft' AND ends_at > now() RETURNING ${CAMPAIGN_COLUMNS}`,
        [id, actorId]
      );
    } catch (error: any) {
      if (error?.code === '23505') throw new ConflictException('Another referral bonus campaign is already launched in this market');
      throw error;
    }
    if (!c) throw new ConflictException('Campaign can no longer be launched');
    this.background(this.notifier.announce(c.id));
    return adminView(c);
  }

  /** Stops new bounties. Bounties already reserved are still paid. */
  async stop(id: string) {
    const [c] = await this.db.query<CampaignRow>(
      `UPDATE public.referral_bounty_campaigns
       SET status = 'ended', end_reason = 'stopped', ended_at = now(), updated_at = now()
       WHERE id = $1 AND status = 'launched' RETURNING ${CAMPAIGN_COLUMNS}`,
      [id]
    );
    if (!c) throw new ConflictException('Campaign is not running');
    return adminView(c);
  }

  private background(work: Promise<unknown>) {
    work.catch((e) => this.logger.error(`Referral bounty background task failed: ${e?.message ?? e}`));
  }

  async detail(id: string) {
    const c = await this.get(id);
    if (c.status === 'draft') return { campaign: adminView(c), referrals: [], notifications: null };
    const [facts, bounties, [notifications]] = await Promise.all([
      loadFacts(this.query, c),
      this.db.query<BountyRow>(`SELECT ${BOUNTY_COLUMNS} FROM public.referral_bounties WHERE campaign_id = $1`, [id]),
      this.db.query(
        `SELECT count(*)::int AS total,
           count(*) FILTER (WHERE push_status = 'sent')::int AS "pushSent",
           count(*) FILTER (WHERE whatsapp_status = 'sent')::int AS "whatsappSent",
           count(*) FILTER (WHERE whatsapp_status = 'failed')::int AS "whatsappFailed"
         FROM public.referral_bounty_notifications WHERE campaign_id = $1`,
        [id]
      ),
    ]);
    const byBusiness = new Map(bounties.map((b) => [b.business_id, b]));
    const shown = facts.filter((f) => byBusiness.has(f.business_id) || c.personas.includes(f.referrer_persona));
    const ids = [...new Set(shown.map((f) => f.referrer_user_id))];
    const people = await this.db.query<{ id: string; name: string }>(
      `SELECT u.id, COALESCE(NULLIF(trim(concat_ws(' ', u.first_name, u.last_name)), ''), b.name, '') AS name
       FROM public.users u LEFT JOIN public.businesses b ON b.user_id = u.id WHERE u.id = ANY ($1::uuid[])`,
      [ids]
    );
    const names = new Map(people.map((p) => [p.id, p.name]));
    const counts = new Map<string, number>();
    for (const b of bounties) counts.set(b.referrer_user_id, (counts.get(b.referrer_user_id) ?? 0) + 1);
    return {
      campaign: adminView(c),
      notifications,
      referrals: shown.map((f) => {
        const b = byBusiness.get(f.business_id);
        return {
          ...this.referralView(c, f, b, counts.get(f.referrer_user_id) ?? 0),
          referrerUserId: f.referrer_user_id,
          referrerName: names.get(f.referrer_user_id) ?? '',
          referrerPersona: f.referrer_persona,
          reviewStatus: f.review_status,
          reviewedAt: iso(f.reviewed_at ?? null),
          // Admins keep seeing the decision even if the referral later became ineligible another way.
          ...(b ? {} : { ...rejectionOf(f), rejectionReason: f.review_status === 'rejected' ? f.review_reason : null }),
          payoutNote: b?.payout_note ?? null,
          qualifiedAt: iso(b?.qualified_at ?? null),
        };
      }),
    };
  }

  private async reviewFacts(id: string, businessId: string) {
    const c = await this.get(id);
    const [f] = c.status === 'draft' ? [] : await loadFacts(this.query, c, { businessId });
    if (!f) throw new NotFoundException('Referral not found');
    return { c, f };
  }

  private async itemPage(businessId: string, offset: number, currency: string) {
    const rows = await this.db.query<ReviewItem>(REVIEW_ITEMS, [businessId, REVIEW_ITEMS_PAGE + 1, offset]);
    return {
      items: rows.slice(0, REVIEW_ITEMS_PAGE).map((r) => {
        const cur = r.currency || currency;
        const mode = normalizeCommissionPricingMode(r.commission_pricing_mode);
        const images = r.images ?? [];
        return {
          id: r.id,
          title: r.name,
          currency: cur,
          clientPrice: listingBuyerPrice({ ...r, currency: cur }),
          netPrice: r.selling_price == null ? null : merchantUnitPriceFromListed(r.selling_price, Number(r.commission_bps ?? 0), cur, mode),
          moderationStatus: r.moderation_status,
          active: !!r.is_active,
          imageCount: images.length,
          images,
        };
      }),
      nextOffset: rows.length > REVIEW_ITEMS_PAGE ? offset + REVIEW_ITEMS_PAGE : null,
    };
  }

  /** Loaded only when an admin opens one referral. */
  async reviewDetail(id: string, businessId: string) {
    const { c, f } = await this.reviewFacts(id, businessId);
    const [[b], page] = await Promise.all([
      this.db.query<ReviewBusiness>(REVIEW_BUSINESS, [c.id, businessId, f.referrer_user_id]),
      this.itemPage(businessId, 0, c.currency),
    ]);
    if (!b) throw new NotFoundException('Referral not found');
    return {
      business: {
        id: f.business_id,
        name: f.business_name,
        logoUrl: b.logo_url || null,
        isRestaurant: !!b.is_restaurant,
        cuisine: b.cuisine_label || null,
        mainInterest: b.main_interest,
        categories: b.categories ?? [],
        city: b.city || null,
        country: f.country_code ?? b.country ?? null,
        signedUpAt: iso(f.created_at),
        contractSigned: f.contract_signed,
        contractSignedAt: f.contract_signed ? iso(b.contract_signed_at) : null,
        storeId: b.is_storefront_visible ? b.location_id ?? f.business_id : null,
      },
      referrer: {
        name: b.referrer_name,
        persona: f.referrer_persona,
        businessName: b.referrer_business_name,
        code: b.referral_code,
      },
      review: f.review_status
        ? { status: f.review_status, reviewedAt: iso(f.reviewed_at ?? null), reviewerName: b.reviewer_name, ...rejectionOf(f) }
        : null,
      approvedItems: Number(f.approved_items),
      totalItems: Number(b.total_items),
      ...page,
    };
  }

  async reviewItems(id: string, businessId: string, offset?: unknown) {
    const { c } = await this.reviewFacts(id, businessId);
    return this.itemPage(businessId, reviewItemsOffset(offset), c.currency);
  }

  /** Records the decision and pays right away on approval. A rejection is final. */
  async review(id: string, businessId: string, approve: boolean, reason: string | undefined, actorId: string, reasonCodes: readonly string[] = []) {
    const note = approve ? null : reason?.trim() || null;
    const codes = approve ? [] : normalizeRejectionCodes(reasonCodes);
    if (!approve && !note && !codes.length) throw new BadRequestException('A reason is required to reject');
    const decided = await this.db.transaction((q) =>
      this.decideReview(q, { id, businessId, approve, actorId, note, codes })
    );
    if (decided.rejected) {
      this.background(this.notifier.notifyRejected(decided.rejected));
      return { outcome: 'rejected' };
    }
    if (decided.outcome === 'reserved') this.background(this.engine.settleBusiness(businessId));
    return { outcome: decided.outcome };
  }

  private async decideReview(
    q: DatabaseQuery,
    input: { id: string; businessId: string; approve: boolean; actorId: string; note: string | null; codes: ReturnType<typeof normalizeRejectionCodes> }
  ) {
    await q(LOCK_RESERVE);
    const { c, f } = await this.reviewable(q, input);
    const language = await this.reviewLanguage(q, input.approve, f.referrer_user_id);
    await this.writeReview(q, c.id, input, language);
    if (!input.approve) {
      return {
        outcome: 'rejected' as const,
        rejected: {
          campaign: c, userId: f.referrer_user_id, persona: f.referrer_persona,
          businessId: input.businessId, businessName: f.business_name, language, codes: input.codes, note: input.note,
        },
      };
    }
    const outcome = await this.engine.reserveWithQuery(q, c.id, input.businessId);
    if (outcome !== 'reserved' && outcome !== 'duplicate') await this.dropApproval(q, c.id, input.businessId);
    return { outcome, rejected: null };
  }

  private async reviewable(
    q: DatabaseQuery,
    input: { id: string; businessId: string; approve: boolean; actorId: string }
  ) {
    const [c] = await q<CampaignRow>(LOCK_CAMPAIGN, [input.id]);
    if (!c) throw new NotFoundException('Campaign not found');
    if (!isCampaignOpen(c, new Date())) throw new ConflictException('Campaign is not running');
    const [f] = await loadFacts(q, c, { businessId: input.businessId });
    if (!f) throw new NotFoundException('Referral not found');
    this.assertReviewActor(f, input.actorId);
    const paid = await q('SELECT 1 FROM public.referral_bounties WHERE business_id = $1', [input.businessId]);
    if (paid.length) throw new ConflictException('This referral already earned a bonus');
    if (f.review_status === 'rejected') throw new ConflictException('This referral was already rejected');
    if (!input.approve && f.review_status === 'approved') throw new ConflictException('This referral was already approved');
    if (input.approve) this.assertApprovable(c, f);
    return { c, f };
  }

  private assertReviewActor(f: ReferralFacts, actorId: string) {
    if (f.referrer_user_id === actorId || f.owner_user_id === actorId) {
      throw new BadRequestException('You cannot review your own referral');
    }
  }

  private assertApprovable(c: CampaignRow, f: ReferralFacts) {
    const e = evaluateReferral(c, { ...f, review_status: 'approved' });
    if (e.stage !== 'qualified') {
      throw new BadRequestException(e.reason ? `Referral is not eligible (${e.reason})` : 'The business has not completed every step');
    }
  }

  private async reviewLanguage(q: DatabaseQuery, approve: boolean, userId: string) {
    if (approve) return null;
    const [ref] = await q<{ preferred_language: string | null }>(
      'SELECT preferred_language FROM public.users WHERE id = $1', [userId]
    );
    return ref?.preferred_language ?? null;
  }

  private async writeReview(
    q: DatabaseQuery,
    campaignId: string,
    input: { businessId: string; approve: boolean; actorId: string; note: string | null; codes: ReturnType<typeof normalizeRejectionCodes> },
    language: string | null
  ) {
    await q(
      `INSERT INTO public.referral_bounty_reviews
         (campaign_id, business_id, status, rejection_reason, reviewed_by_user_id, rejection_codes, rejection_note)
       VALUES ($1, $2, $3, $4, $5, $6::text[], $7)
       ON CONFLICT (campaign_id, business_id) DO UPDATE SET status = EXCLUDED.status,
         rejection_reason = EXCLUDED.rejection_reason, reviewed_by_user_id = EXCLUDED.reviewed_by_user_id,
         rejection_codes = EXCLUDED.rejection_codes, rejection_note = EXCLUDED.rejection_note,
         reviewed_at = now()`,
      [campaignId, input.businessId, input.approve ? 'approved' : 'rejected',
        input.approve ? null : rejectionText(input.codes, input.note, bountyLocale(language)),
        input.actorId, input.codes, input.note]
    );
  }

  /** Approval is durable only when a bounty row exists. */
  private async dropApproval(q: DatabaseQuery, campaignId: string, businessId: string) {
    await q(
      `DELETE FROM public.referral_bounty_reviews
       WHERE campaign_id = $1 AND business_id = $2 AND status = 'approved'`,
      [campaignId, businessId]
    );
  }

  // ---------- referrer ----------

  private referralView(c: CampaignRow, f: ReferralFacts, b: BountyRow | undefined, earned: number) {
    const e = evaluateReferral(c, f);
    const capped = !b && e.stage !== 'ineligible' && !!c.max_bounties_per_referrer && earned >= c.max_bounties_per_referrer;
    return {
      businessId: f.business_id,
      businessName: f.business_name,
      signedUpAt: iso(f.created_at),
      stage: b ? 'qualified' : capped ? 'ineligible' : e.stage,
      reason: b ? null : capped ? 'referrer_cap' : e.reason,
      rejectionReason: !b && e.reason === 'rejected' ? f.review_reason : null,
      ...rejectionOf(!b && e.reason === 'rejected' ? f : { review_status: null, review_reason: null }),
      contractSigned: !!b || f.contract_signed,
      approvedItems: f.approved_items,
      payoutStatus: !b ? null : b.status === 'paid' || b.status === 'wallet' ? b.status : 'processing',
      settledAt: iso(b?.settled_at ?? null),
    };
  }

  private async profile(userId: string): Promise<ReferrerProfile | null> {
    const [p] = await this.db.query<ReferrerProfile>(REFERRER_PROFILE, [userId]);
    return p ?? null;
  }

  /** Lightweight lookup for the Home entry card. */
  async active(userId: string) {
    const live = await this.db.query<CampaignRow>(LIVE_CAMPAIGNS);
    if (!live.length) return { campaign: null };
    return { campaign: liveFor(live, await this.profile(userId)) };
  }

  /**
   * The caller's code, live campaign and ended campaigns they took part in.
   * A fixed number of queries per page, whatever the number of campaigns.
   */
  async history(userId: string, rawLimit?: unknown, rawOffset?: unknown) {
    const { limit, offset } = historyPage(rawLimit, rawOffset);
    const first = offset === 0;
    const [p, live] = await Promise.all([
      this.profile(userId),
      first ? this.db.query<CampaignRow>(LIVE_CAMPAIGNS) : Promise.resolve([] as CampaignRow[]),
    ]);
    const scope = [userId, p?.country_code ?? null, p?.persona ?? null];
    const rows = await this.db.query<HistoryCampaign>(HISTORY_CAMPAIGNS, [...scope, limit + 1, offset]);
    const page = rows.slice(0, limit);
    const ids = page.map((c) => c.id);
    const [bounties, facts] = ids.length
      ? await Promise.all([
          this.db.query<HistoryBounty>(HISTORY_BOUNTIES, [userId, ids]),
          this.db.query<ReferralFacts & { campaign_id: string }>(HISTORY_FACTS, [...scope, ids, HISTORY_REFERRALS_PER_CAMPAIGN + 1]),
        ])
      : [[] as HistoryBounty[], [] as Array<ReferralFacts & { campaign_id: string }>];

    const campaigns = page.map((c) => {
      const earned = bounties.filter((b) => b.campaign_id === c.id && b.referrer_user_id === userId);
      const unpaid = facts.filter((f) => f.campaign_id === c.id && f.referrer_user_id === userId);
      const referrals = [
        // Read from the bonus itself, so it stays visible even if attribution changes later.
        ...earned.map((b) => {
          const payoutStatus = historyPayoutStatus(b.status, b.payout_note);
          return {
            businessId: b.business_id,
            businessName: b.business_name,
            signedUpAt: iso(b.business_created_at),
            outcome: historyOutcome(true, 'approved', null),
            reason: null as string | null,
            rejectionReason: null as string | null,
            ...rejectionOf({ review_status: null, review_reason: null }),
            contractSigned: true,
            itemsDone: true,
            approvedItems: null as number | null,
            amount: Number(b.amount),
            payoutStatus: payoutStatus as string | null,
            payoutPhone: payoutStatus === 'paid' ? maskPhone(b.payout_phone_e164) : null,
            settledAt: iso(b.settled_at),
          };
        }),
        ...unpaid.slice(0, HISTORY_REFERRALS_PER_CAMPAIGN).map((f) => {
          const view = this.referralView(c, f, undefined, earned.length);
          const outcome = historyOutcome(false, f.review_status, view.reason);
          return {
            businessId: view.businessId,
            businessName: view.businessName,
            signedUpAt: view.signedUpAt,
            outcome,
            reason: outcome === 'rejected' ? 'rejected' : view.reason,
            rejectionReason: outcome === 'rejected' ? f.review_reason : null,
            ...rejectionOf(outcome === 'rejected' ? f : { review_status: null, review_reason: null }),
            contractSigned: view.contractSigned,
            itemsDone: Number(f.approved_items) >= c.min_items,
            approvedItems: Number(f.approved_items) as number | null,
            amount: Number(c.bounty_amount),
            payoutStatus: null as string | null,
            payoutPhone: null as string | null,
            settledAt: null as string | null,
          };
        }),
      ];
      return {
        campaign: {
          ...terms(c),
          endsAt: iso(c.closed_at),
          persona: earned[0]?.referrer_persona ?? unpaid[0]?.referrer_persona ?? p?.persona ?? 'business',
        },
        earnedCount: earned.length,
        earnedAmount: earned.reduce((s, b) => s + Number(b.amount), 0),
        hasMoreReferrals: unpaid.length > HISTORY_REFERRALS_PER_CAMPAIGN,
        referrals,
      };
    });
    return {
      referralCode: p?.code ?? null,
      persona: p?.persona ?? null,
      live: liveFor(live, p),
      campaigns,
      nextOffset: rows.length > limit ? offset + limit : null,
    };
  }

  async forUser(id: string, userId: string) {
    const [c] = await this.db.query<CampaignRow>(GET_CAMPAIGN, [id]);
    if (!c || c.status === 'draft') throw new NotFoundException('Campaign not found');
    const [p, bounties] = await Promise.all([
      this.profile(userId),
      this.db.query<BountyRow>(
        `SELECT ${BOUNTY_COLUMNS} FROM public.referral_bounties WHERE campaign_id = $1 AND referrer_user_id = $2`,
        [id, userId]
      ),
    ]);
    const eligible = !!p && p.country_code === c.country_code && c.personas.includes(p.persona);
    if (!eligible && !bounties.length) throw new NotFoundException('Campaign not found');
    const [facts, [phone]] = await Promise.all([
      loadFacts(this.query, c, { referrerUserId: userId, limit: 100 }),
      this.db.query<{ phone_e164: string }>(PAYOUT_PHONE, [userId]),
    ]);
    const byBusiness = new Map(bounties.map((b) => [b.business_id, b]));
    return {
      campaign: { ...terms(c), persona: p?.persona ?? bounties[0].referrer_persona },
      referralCode: p?.code ?? null,
      earnedCount: bounties.length,
      earnedAmount: bounties.reduce((s, b) => s + Number(b.amount), 0),
      payoutPhone: maskPhone(phone?.phone_e164 ?? null),
      referrals: facts.reverse().map((f) => {
        const view = this.referralView(c, f, byBusiness.get(f.business_id), bounties.length);
        const open = view.stage === 'contract' || view.stage === 'items';
        // Same contact the referrer already sees in their referred-businesses list.
        return { ...view, reminderPhone: open ? f.owner_phone : null };
      }),
    };
  }
}

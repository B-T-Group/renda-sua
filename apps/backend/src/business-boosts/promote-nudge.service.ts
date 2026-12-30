import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Configuration } from '../config/configuration';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { DeepLinkService } from '../notifications/deep-link.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PostHogService } from '../posthog/posthog.service';
import { PaymentRoutingService, type PaymentSystemRow } from '../stripe-payments/payment-routing.service';
import {
  BOOST_MIN_ITEMS,
  evaluateBoostEligibility,
} from './boost-eligibility';
import { buildPromoteNudgeMessage, promoteNudgeLocale } from './promote-nudge.messages';

export const PROMOTE_NUDGE_EVENT = 'boost.promote_nudge';
/** Push data.type, so the apps can route a tap to the boost creation screen. */
export const PROMOTE_NUDGE_PUSH_TYPE = 'boost_promote_nudge';
export const PROMOTE_NUDGE_ANALYTICS_EVENT = 'boost_promote_nudge_sent';

/** Samuel, 2026-12-30: at most 2 nudges per business in any rolling 12 months. */
export const PROMOTE_NUDGE_MAX_PER_WINDOW = 2;
export const PROMOTE_NUDGE_WINDOW_DAYS = 365;
/** Default spacing so the two yearly nudges never land close together. */
export const PROMOTE_NUDGE_MIN_GAP_DAYS = 90;
/** Send only when it is this hour (local time of the owner) — late morning. */
export const PROMOTE_NUDGE_LOCAL_HOUR = 10;
const PAGE_SIZE = 200;
const FALLBACK_TIMEZONE = 'UTC';

/** Boost statuses that mean a boost is paid, under review, running or paused. */
export const PROMOTE_NUDGE_LIVE_BOOST_STATUSES = [
  'paid',
  'in_review',
  'submitted',
  'in_meta_review',
  'active',
  'paused',
] as const;

export interface PromoteNudgeCandidate {
  business_id: string;
  user_id: string;
  preferred_language: string | null;
  user_timezone: string | null;
  owner_country: string | null;
  location_country: string | null;
  tips_reminders_enabled: boolean | null;
  lifecycle_status: string | null;
  account_status: string | null;
  user_deleted_at: string | null;
  active_item_count: number | null;
  last_sale_at: string | null;
  has_live_boost: boolean | null;
  push_enabled: boolean | null;
  has_push_token: boolean | null;
}

export type PromoteNudgeSkipReason =
  | 'not_local_send_hour'
  | 'account_inactive'
  | 'business_suspended'
  | 'tips_opt_out'
  | 'live_boost'
  | 'not_suggested'
  | 'cap_reached';

export interface PromoteNudgeRunResult {
  dryRun: boolean;
  scanned: number;
  eligible: number;
  sent: number;
  inAppOnly: number;
  skipped: Record<string, number>;
  /** Dry run only: businesses that would be nudged, by country. */
  wouldSendByCountry: Record<string, number>;
}

// Keyset pagination on business_id (primary key). The view already keeps only businesses.
const CANDIDATES_GQL = `
  query PromoteNudgeCandidates($after: uuid!, $limit: Int!, $minItems: Int!) {
    boost_promote_nudge_candidates(
      where: { business_id: { _gt: $after }, active_item_count: { _gte: $minItems } }
      order_by: { business_id: asc }
      limit: $limit
    ) {
      business_id
      user_id
      preferred_language
      user_timezone
      owner_country
      location_country
      tips_reminders_enabled
      lifecycle_status
      account_status
      user_deleted_at
      active_item_count
      last_sale_at
      has_live_boost
      push_enabled
      has_push_token
    }
  }
`;

const ZERO_UUID = '00000000-0000-0000-0000-000000000000';

const PAYMENT_SYSTEMS_GQL = `
  query PromoteNudgePaymentSystems {
    supported_payment_systems(where: { active: { _eq: true } }) { name country }
  }
`;

// Ledger pre-filter (one query per page): the claim function re-checks atomically.
const LEDGER_GQL = `
  query PromoteNudgeLedger($businessIds: [uuid!]!, $since: timestamptz!) {
    boost_promote_nudge_sends(
      where: { business_id: { _in: $businessIds }, sent_at: { _gt: $since } }
      order_by: { sent_at: desc }
    ) { business_id sent_at }
  }
`;

const CLAIM_GQL = `
  mutation ClaimPromoteNudge(
    $businessId: uuid!
    $userId: uuid!
    $key: String!
    $sentOn: date!
    $country: String
    $language: String
    $maxPerWindow: Int!
    $windowDays: Int!
    $minGapDays: Int!
    $now: timestamptz!
  ) {
    claim_boost_promote_nudge(
      args: {
        p_business_id: $businessId
        p_user_id: $userId
        p_idempotency_key: $key
        p_sent_on: $sentOn
        p_country_code: $country
        p_language: $language
        p_max_per_window: $maxPerWindow
        p_window_days: $windowDays
        p_min_gap_days: $minGapDays
        p_now: $now
      }
    ) { id }
  }
`;

const INSERT_NOTICE_GQL = `
  mutation InsertPromoteNudgeNotice($object: user_messages_insert_input!) {
    insert_user_messages_one(
      object: $object
      on_conflict: { constraint: user_messages_notice_idempotency_key_key, update_columns: [] }
    ) { id }
  }
`;

const DAY_MS = 24 * 60 * 60 * 1000;

export function promoteNudgeIdempotencyKey(businessId: string, now: Date): string {
  return PROMOTE_NUDGE_EVENT + ':' + businessId + ':' + now.toISOString().slice(0, 10);
}

/** Hour of day (0-23) at `at` in `timeZone`; invalid zones fall back to UTC. */
export function localHour(at: Date, timeZone: string | null | undefined): number {
  const zone = (timeZone || '').trim() || FALLBACK_TIMEZONE;
  for (const tz of [zone, FALLBACK_TIMEZONE]) {
    try {
      const text = new Intl.DateTimeFormat('en-US', {
        timeZone: tz,
        hour: 'numeric',
        hourCycle: 'h23',
      }).format(at);
      const hour = Number(text);
      if (Number.isFinite(hour)) return hour % 24;
    } catch {
      // try UTC
    }
  }
  return at.getUTCHours();
}

/** Ledger cap check used for the dry run and as a pre-filter; the DB function is authoritative. */
export function promoteNudgeCapAllows(
  sentAt: readonly Date[],
  now: Date,
  caps = {
    maxPerWindow: PROMOTE_NUDGE_MAX_PER_WINDOW,
    windowDays: PROMOTE_NUDGE_WINDOW_DAYS,
    minGapDays: PROMOTE_NUDGE_MIN_GAP_DAYS,
  }
): boolean {
  const t = now.getTime();
  const inWindow = sentAt.filter((d) => d.getTime() > t - caps.windowDays * DAY_MS);
  if (inWindow.length >= caps.maxPerWindow) return false;
  const last = sentAt.reduce<number | null>((m, d) => (m === null || d.getTime() > m ? d.getTime() : m), null);
  if (last !== null && last > t - caps.minGapDays * DAY_MS) return false;
  const today = now.toISOString().slice(0, 10);
  if (sentAt.some((d) => d.toISOString().slice(0, 10) === today)) return false;
  return true;
}

/**
 * Daily promote nudge (Samuel, 2026-12-30). Push only, no WhatsApp or email.
 * Sends an eligible business owner one in-app notice plus a push inviting them to promote
 * (boost) their business, only while the dashboard would suggest promoting
 * (shared evaluateBoostEligibility: >= 5 active items, payment-supported country, no sale in
 * 15 days or never sold). Caps live in the database (claim_boost_promote_nudge).
 */
@Injectable()
export class PromoteNudgeService {
  private readonly logger = new Logger(PromoteNudgeService.name);

  constructor(
    private readonly hasura: HasuraSystemService,
    private readonly notifications: NotificationsService,
    private readonly deepLinks: DeepLinkService,
    private readonly routing: PaymentRoutingService,
    private readonly config: ConfigService<Configuration>,
    private readonly posthog: PostHogService
  ) {}

  async run(options: { now?: Date; dryRun?: boolean; ignoreLocalHour?: boolean } = {}): Promise<PromoteNudgeRunResult> {
    const now = options.now ?? new Date();
    const dryRun = options.dryRun === true;
    const result: PromoteNudgeRunResult = {
      dryRun,
      scanned: 0,
      eligible: 0,
      sent: 0,
      inAppOnly: 0,
      skipped: {},
      wouldSendByCountry: {},
    };
    const systems = await this.loadPaymentSystems();
    let after = ZERO_UUID;
    for (;;) {
      const page = await this.loadPage(after);
      if (page.length === 0) break;
      result.scanned += page.length;
      after = page[page.length - 1].business_id;
      const ledger = await this.loadLedger(page.map((c) => c.business_id), now);
      for (const c of page) {
        try {
          await this.handleCandidate(c, systems, ledger.get(c.business_id) ?? [], now, dryRun, options.ignoreLocalHour === true, result);
        } catch (error: unknown) {
          this.logger.warn(
            'Promote nudge failed for business ' + c.business_id + ': ' +
              (error instanceof Error ? error.message : String(error))
          );
        }
      }
      if (page.length < PAGE_SIZE) break;
    }
    return result;
  }

  private skip(result: PromoteNudgeRunResult, reason: PromoteNudgeSkipReason): void {
    result.skipped[reason] = (result.skipped[reason] ?? 0) + 1;
  }

  private async handleCandidate(
    c: PromoteNudgeCandidate,
    systems: PaymentSystemRow[],
    sentAt: Date[],
    now: Date,
    dryRun: boolean,
    ignoreLocalHour: boolean,
    result: PromoteNudgeRunResult
  ): Promise<void> {
    if (!ignoreLocalHour && localHour(now, c.user_timezone) !== PROMOTE_NUDGE_LOCAL_HOUR) {
      return this.skip(result, 'not_local_send_hour');
    }
    if (c.account_status === 'deleted' || c.user_deleted_at) return this.skip(result, 'account_inactive');
    if (c.lifecycle_status === 'suspended') return this.skip(result, 'business_suspended');
    if (c.tips_reminders_enabled === false) return this.skip(result, 'tips_opt_out');
    if (c.has_live_boost === true) return this.skip(result, 'live_boost');

    const eligibility = evaluateBoostEligibility(
      {
        ownerCountry: c.owner_country,
        locationCountry: c.location_country,
        itemCount: Number(c.active_item_count ?? 0) || 0,
        supportedPaymentSystems: systems,
        lastSaleAt: c.last_sale_at,
      },
      this.routing,
      { includeDashboard: true, now }
    );
    if (eligibility.suggestPromoteNoRecentSales !== true) return this.skip(result, 'not_suggested');
    result.eligible += 1;

    if (!promoteNudgeCapAllows(sentAt, now)) return this.skip(result, 'cap_reached');

    const country = eligibility.country ?? 'unknown';
    if (dryRun) {
      result.wouldSendByCountry[country] = (result.wouldSendByCountry[country] ?? 0) + 1;
      return;
    }

    const locale = promoteNudgeLocale(c.preferred_language);
    const key = promoteNudgeIdempotencyKey(c.business_id, now);
    const claim = await this.hasura.executeMutation<{ claim_boost_promote_nudge: Array<{ id: string }> }>(CLAIM_GQL, {
      businessId: c.business_id,
      userId: c.user_id,
      key,
      sentOn: now.toISOString().slice(0, 10),
      country: eligibility.country,
      language: locale,
      maxPerWindow: PROMOTE_NUDGE_MAX_PER_WINDOW,
      windowDays: PROMOTE_NUDGE_WINDOW_DAYS,
      minGapDays: PROMOTE_NUDGE_MIN_GAP_DAYS,
      now: now.toISOString(),
    });
    if (!claim?.claim_boost_promote_nudge?.[0]?.id) return this.skip(result, 'cap_reached');

    const { title, body } = buildPromoteNudgeMessage(c.preferred_language);
    const links = this.deepLinks.custom('business/boosts/new', '/business/boosts/new');
    const payload = {
      path: links.path,
      url: links.path,
      appUrl: links.app,
      event: PROMOTE_NUDGE_EVENT,
      type: PROMOTE_NUDGE_PUSH_TYPE,
      persona: 'business',
      businessId: c.business_id,
      screen: 'BusinessBoostCreate',
    };
    const inserted = await this.hasura.executeMutation<{ insert_user_messages_one: { id: string } | null }>(
      INSERT_NOTICE_GQL,
      {
        object: {
          user_id: c.user_id,
          entity_type: 'business',
          entity_id: c.business_id,
          message_type: 'SYSTEM',
          message: title + '. ' + body,
          message_payload: payload,
          notice_idempotency_key: key,
        },
      }
    );
    result.sent += 1;
    // Push only when the in-app row was created now, the owner allows push, and a token exists.
    const canPush =
      !!inserted?.insert_user_messages_one?.id &&
      c.push_enabled !== false &&
      c.has_push_token === true &&
      this.config.get('push')?.enabled === true;
    if (canPush) {
      await this.notifications.sendBoostMerchantPush({ userId: c.user_id, title, body, data: payload });
    } else {
      result.inAppOnly += 1;
    }
    this.track(c, country, locale, canPush);
  }

  private track(c: PromoteNudgeCandidate, country: string, locale: string, pushed: boolean): void {
    try {
      this.posthog.capture({
        distinctId: c.user_id,
        event: PROMOTE_NUDGE_ANALYTICS_EVENT,
        properties: {
          business_id: c.business_id,
          country_code: country,
          language: locale,
          push_sent: pushed,
        },
      });
    } catch {
      // analytics never fails the job
    }
  }

  private async loadPage(after: string): Promise<PromoteNudgeCandidate[]> {
    const res = await this.hasura.executeQuery<{ boost_promote_nudge_candidates: PromoteNudgeCandidate[] }>(
      CANDIDATES_GQL,
      { after, limit: PAGE_SIZE, minItems: BOOST_MIN_ITEMS }
    );
    return res?.boost_promote_nudge_candidates ?? [];
  }

  private async loadPaymentSystems(): Promise<PaymentSystemRow[]> {
    const res = await this.hasura.executeQuery<{ supported_payment_systems: PaymentSystemRow[] }>(PAYMENT_SYSTEMS_GQL, {});
    return res?.supported_payment_systems ?? [];
  }

  private async loadLedger(businessIds: string[], now: Date): Promise<Map<string, Date[]>> {
    const map = new Map<string, Date[]>();
    if (businessIds.length === 0) return map;
    // Everything ever sent matters for the 90-day gap; rows older than the window still count
    // for the gap only if within 90 days, which is inside the window. So window is enough.
    const since = new Date(now.getTime() - PROMOTE_NUDGE_WINDOW_DAYS * DAY_MS).toISOString();
    const res = await this.hasura.executeQuery<{
      boost_promote_nudge_sends: Array<{ business_id: string; sent_at: string }>;
    }>(LEDGER_GQL, { businessIds, since });
    for (const row of res?.boost_promote_nudge_sends ?? []) {
      const list = map.get(row.business_id) ?? [];
      list.push(new Date(row.sent_at));
      map.set(row.business_id, list);
    }
    return map;
  }
}

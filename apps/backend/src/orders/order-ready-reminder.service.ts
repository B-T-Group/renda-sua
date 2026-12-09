import { Injectable, Logger } from '@nestjs/common';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { NotificationsService } from '../notifications/notifications.service';
import { FulfillmentPromiseService } from './fulfillment-promise.service';
import {
  isReadyReminderEligible,
  planReadyReminder,
  type ReadyReminderKind,
} from './order-ready-reminder.util';

const DAY_MS = 24 * 60 * 60 * 1000;
const CANDIDATE_LIMIT = 1000;

interface CandidateWindow {
  preferred_date: string | null;
  time_slot_start: string | null;
  time_slot_end: string | null;
  created_at: string | null;
  order: {
    id: string;
    current_status: string;
    fulfillment_timing: string | null;
    fulfillment_method: string | null;
    payment_status: string | null;
    pay_after_merchant_confirm: boolean | null;
    business_location?: { address?: { country?: string | null } | null } | null;
    delivery_address?: { country?: string | null } | null;
  } | null;
}

interface ReminderOrderDetail {
  id: string;
  order_number: string;
  current_status: string;
  fulfillment_timing: string | null;
  fulfillment_method: string | null;
  payment_status: string | null;
  pay_after_merchant_confirm: boolean | null;
  business_location_id: string | null;
  business?: {
    user_id?: string | null;
    user?: { preferred_language?: string | null } | null;
  } | null;
  order_items?: Array<{ item_name?: string | null }>;
  order_items_aggregate?: { aggregate?: { count?: number | null } | null } | null;
}

/**
 * Lean first pass: confirmed windows dated within a day of today (UTC) whose
 * order is still unready. Driven from delivery_time_windows by
 * idx_delivery_time_windows_date (preferred_date range, a handful of days),
 * then one primary-key lookup per order. The business-facing columns are
 * fetched only for the few orders that are actually due (second pass).
 */
const CANDIDATES_QUERY = `
  query OrderReadyReminderCandidates($from: date!, $to: date!, $limit: Int!) {
    delivery_time_windows(
      where: {
        is_confirmed: { _eq: true }
        preferred_date: { _gte: $from, _lte: $to }
        order: {
          current_status: { _in: [confirmed, preparing] }
          fulfillment_timing: { _eq: "scheduled" }
          fulfillment_method: { _in: [pickup, delivery] }
        }
      }
      order_by: [{ preferred_date: asc }, { created_at: asc }]
      limit: $limit
    ) {
      preferred_date
      time_slot_start
      time_slot_end
      created_at
      order {
        id
        current_status
        fulfillment_timing
        fulfillment_method
        payment_status
        pay_after_merchant_confirm
        business_location { address { country } }
        delivery_address { country }
      }
    }
  }
`;

const DETAIL_QUERY = `
  query OrderReadyReminderDetail($ids: [uuid!]!) {
    orders(where: { id: { _in: $ids } }) {
      id
      order_number
      current_status
      fulfillment_timing
      fulfillment_method
      payment_status
      pay_after_merchant_confirm
      business_location_id
      business { user_id user { preferred_language } }
      order_items(order_by: { created_at: asc }, limit: 1) { item_name }
      order_items_aggregate { aggregate { count } }
    }
  }
`;

/** Primary key of order_ready_reminders (order, kind, pickup instant): the idempotency key. */
export const ORDER_READY_REMINDERS_PKEY = 'order_ready_reminders_pkey';

const CLAIM_MUTATION = `
  mutation ClaimOrderReadyReminder($object: order_ready_reminders_insert_input!) {
    insert_order_ready_reminders_one(
      object: $object
      on_conflict: { constraint: ${ORDER_READY_REMINDERS_PKEY}, update_columns: [] }
    ) {
      order_id
    }
  }
`;

const UNCLAIM_MUTATION = `
  mutation UnclaimOrderReadyReminder($orderId: uuid!, $kind: smallint!, $pickupAt: timestamptz!) {
    delete_order_ready_reminders_by_pk(order_id: $orderId, kind: $kind, pickup_at: $pickupAt) {
      order_id
    }
  }
`;

export interface ReadyReminderSweepResult {
  candidates: number;
  due: number;
  sent: number;
}

/**
 * Per-minute sweep behind the "Is order X ready?" reminders for scheduled
 * (slot) orders: one at the slot start - 30 min, one at - 15 min, to the
 * business owner and order-manager delegates by push. The mark-ready WhatsApp
 * template goes only to the business owner, and only for the T-30 reminder
 * (T-15 and delegates stay push-only). The send is claimed first by inserting
 * (order, kind, pickup instant) into order_ready_reminders on its primary key,
 * so concurrent instances and repeated sweeps notify once, a moved slot
 * re-arms both reminders, and an order confirmed late gets one reminder now
 * (never a missed one, late). Singleton: it must not inject request-scoped
 * providers.
 */
@Injectable()
export class OrderReadyReminderService {
  private readonly logger = new Logger(OrderReadyReminderService.name);

  constructor(
    private readonly hasura: HasuraSystemService,
    private readonly notifications: NotificationsService,
    private readonly promise: FulfillmentPromiseService
  ) {}

  async runSweep(now: Date = new Date()): Promise<ReadyReminderSweepResult> {
    const windows = await this.loadCandidateWindows(now);
    const due = await this.dueOrders(windows, now);
    if (due.size === 0) return { candidates: windows.length, due: 0, sent: 0 };
    const details = await this.loadDetails([...due.keys()]);
    let sent = 0;
    for (const order of details) {
      const target = due.get(order.id);
      if (!target || !isReadyReminderEligible(order)) continue;
      sent += await this.remind(order, target.pickupAt, target.send, target.skip);
    }
    return { candidates: windows.length, due: due.size, sent };
  }

  private async loadCandidateWindows(now: Date): Promise<CandidateWindow[]> {
    // Every zone's local date for an instant in the next 30 min is within a day of the UTC date.
    const res = await this.hasura.executeQuery<{
      delivery_time_windows: CandidateWindow[];
    }>(CANDIDATES_QUERY, {
      from: this.dateOnly(new Date(now.getTime() - DAY_MS)),
      to: this.dateOnly(new Date(now.getTime() + DAY_MS)),
      limit: CANDIDATE_LIMIT,
    });
    const rows = res?.delivery_time_windows ?? [];
    if (rows.length >= CANDIDATE_LIMIT) {
      this.logger.warn(`Ready reminder candidates hit the ${CANDIDATE_LIMIT} row cap`);
    }
    return rows;
  }

  /** Orders with a reminder due now, keyed by order id (latest window wins). */
  private async dueOrders(
    windows: CandidateWindow[],
    now: Date
  ): Promise<Map<string, { pickupAt: Date; send: ReadyReminderKind; skip: ReadyReminderKind[] }>> {
    const latest = new Map<string, CandidateWindow>();
    for (const w of windows) {
      const id = w.order?.id;
      if (!id || !w.order || !isReadyReminderEligible(w.order)) continue;
      const prev = latest.get(id);
      if (!prev || String(w.created_at ?? '') >= String(prev.created_at ?? '')) {
        latest.set(id, w);
      }
    }
    const zones = new Map<string, Promise<string>>();
    const due = new Map<string, { pickupAt: Date; send: ReadyReminderKind; skip: ReadyReminderKind[] }>();
    for (const [id, w] of latest) {
      const country =
        w.order?.business_location?.address?.country ||
        w.order?.delivery_address?.country ||
        'GA';
      let zone = zones.get(country);
      if (!zone) {
        zone = this.promise.timezoneForCountry(country);
        zones.set(country, zone);
      }
      const pickupAt = this.pickupInstant(w, await zone);
      if (!pickupAt) continue;
      const plan = planReadyReminder(now, pickupAt);
      if (plan.send) due.set(id, { pickupAt, send: plan.send, skip: plan.skip });
    }
    return due;
  }

  private pickupInstant(w: CandidateWindow, timezone: string): Date | null {
    if (!w.preferred_date || !w.time_slot_start) return null;
    const slot = this.promise.computeScheduledPromise(
      w.preferred_date,
      w.time_slot_start,
      w.time_slot_end || w.time_slot_start,
      timezone
    );
    if (!slot) return null;
    // Whole seconds: the instant is part of the idempotency key.
    return new Date(Math.floor(slot.promisedReadyAt.getTime() / 1000) * 1000);
  }

  private async loadDetails(ids: string[]): Promise<ReminderOrderDetail[]> {
    const res = await this.hasura.executeQuery<{ orders: ReminderOrderDetail[] }>(
      DETAIL_QUERY,
      { ids }
    );
    return res?.orders ?? [];
  }

  private async remind(
    order: ReminderOrderDetail,
    pickupAt: Date,
    kind: ReadyReminderKind,
    skip: ReadyReminderKind[]
  ): Promise<number> {
    const pickupIso = pickupAt.toISOString();
    for (const skipped of skip) {
      await this.claim(order.id, skipped, pickupIso, true);
    }
    if (!(await this.claim(order.id, kind, pickupIso, false))) return 0;
    try {
      await this.notifications.sendOrderReadyReminderNotifications({
        orderId: order.id,
        orderNumber: order.order_number,
        itemName: order.order_items?.[0]?.item_name,
        itemCount: order.order_items_aggregate?.aggregate?.count ?? order.order_items?.length ?? 0,
        pickupAt: pickupIso,
        reminderKind: kind,
        businessUserId: order.business?.user_id,
        businessLocationId: order.business_location_id,
        preferredLanguage: order.business?.user?.preferred_language,
      });
      return 1;
    } catch (error: unknown) {
      // Nothing went out: give the claim back so the next sweep retries.
      this.logger.warn(
        `Ready reminder ${kind} for order ${order.id} failed, unclaiming: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
      await this.unclaim(order.id, kind, pickupIso);
      return 0;
    }
  }

  /** True when this call inserted the row (so this caller owns the send). */
  private async claim(
    orderId: string,
    kind: ReadyReminderKind,
    pickupIso: string,
    skipped: boolean
  ): Promise<boolean> {
    try {
      const res = await this.hasura.executeMutation<{
        insert_order_ready_reminders_one: { order_id: string } | null;
      }>(CLAIM_MUTATION, {
        object: { order_id: orderId, kind, pickup_at: pickupIso, skipped },
      });
      return !!res?.insert_order_ready_reminders_one;
    } catch (error: unknown) {
      this.logger.warn(
        `Ready reminder claim failed for order ${orderId} (${kind}): ${
          error instanceof Error ? error.message : String(error)
        }`
      );
      return false;
    }
  }

  private async unclaim(
    orderId: string,
    kind: ReadyReminderKind,
    pickupIso: string
  ): Promise<void> {
    try {
      await this.hasura.executeMutation(UNCLAIM_MUTATION, {
        orderId,
        kind,
        pickupAt: pickupIso,
      });
    } catch (error: unknown) {
      this.logger.error(
        `Ready reminder unclaim failed for order ${orderId} (${kind}): ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }
  }

  private dateOnly(d: Date): string {
    return d.toISOString().slice(0, 10);
  }
}

import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Configuration } from '../config/configuration';
import { DeliveryConfigService } from '../delivery-configs/delivery-configs.service';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import type { DeliveryOverdueStage } from '../notifications/delivery-overdue-push.messages';
import { NotificationsService } from '../notifications/notifications.service';
import {
  isOrderWindowStale,
  resolveCleanupTimezone,
  type CleanupWindowOrder,
} from './order-cleanup-window.util';
import { IN_DELIVERY_OVERDUE_STATUSES } from './order-cleanup.constants';
import {
  DELIVERY_OVERDUE_ESCALATION_STEP,
  planDeliveryOverdue,
} from './order-delivery-overdue.util';
import { OrderEventsService } from './order-events.service';
import { OrderRiskContextService } from './order-risk-context.service';
import { OrderRiskIncidentsService } from './order-risk-incidents.service';
import type { OrderRiskSeverity } from './order-risk.types';

const PAGE_SIZE = 200;
const MAX_PAGES = 10;

interface PartyRow {
  user_id?: string | null;
  user?: { preferred_language?: string | null; timezone?: string | null } | null;
}

export interface OverdueOrderRow extends CleanupWindowOrder {
  id: string;
  order_number: string;
  current_status: string;
  delivery_overdue_at: string | null;
  delivery_overdue_notices_sent: number | null;
  delivery_overdue_escalated_at: string | null;
  client?: PartyRow | null;
  business?: PartyRow | null;
  assigned_agent?: PartyRow | null;
}

const WINDOW_FIELDS = `
  id
  order_number
  current_status
  pickup_by
  promised_fulfill_by
  delivery_overdue_at
  delivery_overdue_notices_sent
  delivery_overdue_escalated_at
  delivery_time_window { preferred_date time_slot_end }
  delivery_address { country }
  business_location { address { country } }
`;

const PARTY_FIELDS = `
  client { user_id user { preferred_language timezone } }
  business { user_id user { preferred_language } }
  assigned_agent { user_id user { preferred_language } }
`;

/**
 * Coarse filter for orders that may have gone overdue (precise window + grace
 * check in Node, same rule the daily cleanup used). In-delivery statuses are a
 * small set served by idx_orders_current_status.
 */
const MARK_CANDIDATES_QUERY = `
  query DeliveryOverdueCandidates(
    $statuses: [order_status!]!
    $todayUtc: date!
    $cutoff: timestamptz!
    $limit: Int!
    $offset: Int!
  ) {
    orders(
      where: {
        current_status: { _in: $statuses }
        fulfillment_method: { _neq: pickup }
        delivery_overdue_at: { _is_null: true }
        _or: [
          { pickup_by: { _lt: $cutoff } }
          { promised_fulfill_by: { _lt: $cutoff } }
          { delivery_time_window: { preferred_date: { _lt: $todayUtc } } }
        ]
      }
      order_by: [{ pickup_by: asc_nulls_last }, { id: asc }]
      limit: $limit
      offset: $offset
    ) { ${WINDOW_FIELDS} client { user { timezone } } }
  }
`;

/** Open overdue deliveries: served by the idx_orders_delivery_overdue_open partial index. */
const OPEN_OVERDUE_QUERY = `
  query OpenOverdueDeliveries($statuses: [order_status!]!, $limit: Int!, $offset: Int!) {
    orders(
      where: {
        delivery_overdue_at: { _is_null: false }
        delivery_overdue_escalated_at: { _is_null: true }
        current_status: { _in: $statuses }
      }
      order_by: [{ delivery_overdue_at: asc }, { id: asc }]
      limit: $limit
      offset: $offset
    ) { ${WINDOW_FIELDS} ${PARTY_FIELDS} }
  }
`;

const MARK_MUTATION = `
  mutation MarkDeliveryOverdue($id: uuid!, $statuses: [order_status!]!, $at: timestamptz!) {
    update_orders(
      where: {
        id: { _eq: $id }
        current_status: { _in: $statuses }
        delivery_overdue_at: { _is_null: true }
      }
      _set: { delivery_overdue_at: $at }
    ) { affected_rows }
  }
`;

const CLAIM_NOTICE_MUTATION = `
  mutation ClaimDeliveryOverdueNotice(
    $id: uuid!
    $statuses: [order_status!]!
    $from: smallint!
    $to: smallint!
  ) {
    update_orders(
      where: {
        id: { _eq: $id }
        current_status: { _in: $statuses }
        delivery_overdue_escalated_at: { _is_null: true }
        delivery_overdue_notices_sent: { _eq: $from }
      }
      _set: { delivery_overdue_notices_sent: $to }
    ) { affected_rows }
  }
`;

const CLAIM_ESCALATION_MUTATION = `
  mutation ClaimDeliveryOverdueEscalation($id: uuid!, $statuses: [order_status!]!, $at: timestamptz!) {
    update_orders(
      where: {
        id: { _eq: $id }
        current_status: { _in: $statuses }
        delivery_overdue_escalated_at: { _is_null: true }
      }
      _set: { delivery_overdue_escalated_at: $at }
    ) { affected_rows }
  }
`;

export interface DeliveryOverdueSweepResult {
  skipped?: boolean;
  marked: number;
  notices: number;
  escalated: number;
}

/**
 * Overdue in-delivery orders (picked_up / in_transit / out_for_delivery past the
 * window + ORDER_CLEANUP_GRACE_HOURS). They used to be auto-failed by the daily
 * cleanup while the item was still with the agent. Now:
 *
 * - mark once: orders.delivery_overdue_at by CAS (IS NULL), status unchanged, so the
 *   agent can still mark delivered (no GPS / proximity check) and the client can
 *   still confirm;
 * - step 0 (first daytime hour): push to agent, business and client + ops alert
 *   (order-risk `delivery_delayed`, warning);
 * - steps 1 and 2 (every 24 h): push reminder to agent and business;
 * - step 3 (72 h): ops escalation (critical) + client update; the schedule ends.
 *
 * Party notices only go out 08:00 to 20:59 in the order's timezone. Every send is
 * claimed first by CAS on orders.delivery_overdue_notices_sent /
 * delivery_overdue_escalated_at, so overlapping sweeps or instances send once.
 * Nothing here moves money or changes the order status.
 */
@Injectable()
export class OrderDeliveryOverdueService {
  private readonly logger = new Logger(OrderDeliveryOverdueService.name);

  constructor(
    private readonly hasura: HasuraSystemService,
    private readonly notifications: NotificationsService,
    private readonly deliveryConfig: DeliveryConfigService,
    private readonly incidents: OrderRiskIncidentsService,
    private readonly riskContext: OrderRiskContextService,
    private readonly events: OrderEventsService,
    private readonly config: ConfigService<Configuration>
  ) {}

  async runSweep(now: Date = new Date()): Promise<DeliveryOverdueSweepResult> {
    const cfg = this.config.get<Configuration['order']>('order');
    if (cfg?.cleanupEnabled === false) {
      return { skipped: true, marked: 0, notices: 0, escalated: 0 };
    }
    const graceHours = cfg?.cleanupGraceHours ?? 24;
    const zones = new Map<string, Promise<string>>();
    const marked = await this.markOverdue(now, graceHours, zones);
    const { notices, escalated } = await this.processOpen(now, zones);
    return { marked, notices, escalated };
  }

  private async markOverdue(
    now: Date,
    graceHours: number,
    zones: Map<string, Promise<string>>
  ): Promise<number> {
    const cutoff = new Date(now.getTime() - graceHours * 60 * 60 * 1000).toISOString();
    const todayUtc = now.toISOString().slice(0, 10);
    let marked = 0;
    for (let page = 0, offset = 0; page < MAX_PAGES; page += 1) {
      const res = await this.hasura.executeQuery<{ orders: OverdueOrderRow[] }>(
        MARK_CANDIDATES_QUERY,
        {
          statuses: [...IN_DELIVERY_OVERDUE_STATUSES],
          todayUtc,
          cutoff,
          limit: PAGE_SIZE,
          offset,
        }
      );
      const rows = res?.orders ?? [];
      let markedThisPage = 0;
      for (const order of rows) {
        const tz = await this.timezoneFor(order, zones);
        if (!isOrderWindowStale(order, graceHours, tz, now)) continue;
        if (await this.markOne(order, now)) {
          marked += 1;
          markedThisPage += 1;
        }
      }
      if (rows.length < PAGE_SIZE) break;
      // Marked rows drop out of the next page (delivery_overdue_at no longer null).
      offset += rows.length - markedThisPage;
    }
    return marked;
  }

  private async markOne(order: OverdueOrderRow, now: Date): Promise<boolean> {
    const res = await this.hasura.executeMutation<{
      update_orders: { affected_rows: number } | null;
    }>(MARK_MUTATION, {
      id: order.id,
      statuses: [...IN_DELIVERY_OVERDUE_STATUSES],
      at: now.toISOString(),
    });
    const ok = (res?.update_orders?.affected_rows ?? 0) === 1;
    if (ok) {
      await this.events.recordEvent({
        orderId: order.id,
        eventType: 'delivery_overdue_marked',
        actorType: 'system',
        payload: { status: order.current_status },
      });
    }
    return ok;
  }

  private async processOpen(
    now: Date,
    zones: Map<string, Promise<string>>
  ): Promise<{ notices: number; escalated: number }> {
    let notices = 0;
    let escalated = 0;
    for (let page = 0, offset = 0; page < MAX_PAGES; page += 1) {
      const res = await this.hasura.executeQuery<{ orders: OverdueOrderRow[] }>(
        OPEN_OVERDUE_QUERY,
        {
          statuses: [...IN_DELIVERY_OVERDUE_STATUSES],
          limit: PAGE_SIZE,
          offset,
        }
      );
      const rows = res?.orders ?? [];
      let escalatedThisPage = 0;
      for (const order of rows) {
        try {
          const tz = await this.timezoneFor(order, zones);
          const action = planDeliveryOverdue(order, now, tz);
          if (action.kind === 'notice') {
            notices += await this.sendNotice(order, action.step, action.fromSent);
          } else if (action.kind === 'escalate') {
            const n = await this.escalate(order, now);
            escalated += n;
            escalatedThisPage += n;
          }
        } catch (error: unknown) {
          // Isolate per order so one bad row cannot starve the rest of the sweep.
          this.logger.error(
            `Delivery overdue step failed for order ${order.id}: ${
              error instanceof Error ? error.message : String(error)
            }`
          );
        }
      }
      if (rows.length < PAGE_SIZE) break;
      // Escalated rows leave the open set (escalated_at no longer null).
      offset += rows.length - escalatedThisPage;
    }
    return { notices, escalated };
  }

  private async sendNotice(
    order: OverdueOrderRow,
    step: number,
    fromSent: number
  ): Promise<number> {
    if (!(await this.claimNotice(order.id, fromSent, step + 1))) return 0;
    // First notice for this order (normally step 0; later if sweeps were down).
    const first = fromSent === 0;
    const stage: DeliveryOverdueStage = first ? 'initial' : 'reminder';
    try {
      await this.notifications.sendDeliveryOverdueNotices({
        orderId: order.id,
        orderNumber: order.order_number,
        stage,
        step,
        recipients: [
          this.party(order.assigned_agent, 'agent'),
          this.party(order.business, 'business'),
          // The client hears once at the start and once at escalation, not daily.
          ...(first ? [this.party(order.client, 'client')] : []),
        ],
      });
    } catch (error: unknown) {
      // Nothing went out: give the claim back so the next daytime sweep retries.
      await this.claimNotice(order.id, step + 1, fromSent);
      throw error;
    }
    if (first) {
      await this.alertOps(
        order,
        'warning',
        'Delivery overdue: past window + grace; item still with the agent'
      );
    }
    await this.events.recordEvent({
      orderId: order.id,
      eventType: 'delivery_overdue_notice_sent',
      actorType: 'system',
      payload: { step, stage },
    });
    return 1;
  }

  private async escalate(order: OverdueOrderRow, now: Date): Promise<number> {
    const res = await this.hasura.executeMutation<{
      update_orders: { affected_rows: number } | null;
    }>(CLAIM_ESCALATION_MUTATION, {
      id: order.id,
      statuses: [...IN_DELIVERY_OVERDUE_STATUSES],
      at: now.toISOString(),
    });
    if ((res?.update_orders?.affected_rows ?? 0) !== 1) return 0;
    await this.alertOps(
      order,
      'critical',
      `Delivery overdue ${DELIVERY_OVERDUE_ESCALATION_STEP} days: agent and store reminders went unanswered`
    );
    try {
      await this.notifications.sendDeliveryOverdueNotices({
        orderId: order.id,
        orderNumber: order.order_number,
        stage: 'escalated',
        step: DELIVERY_OVERDUE_ESCALATION_STEP,
        recipients: [this.party(order.client, 'client')],
      });
    } catch (error: unknown) {
      this.logger.warn(
        `Delivery overdue client update failed for ${order.id}: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }
    await this.events.recordEvent({
      orderId: order.id,
      eventType: 'delivery_overdue_escalated',
      actorType: 'system',
      payload: { step: DELIVERY_OVERDUE_ESCALATION_STEP },
    });
    return 1;
  }

  /** Ops queue: the existing order-risk incident + superuser / order-manager alert. */
  private async alertOps(
    order: OverdueOrderRow,
    severity: OrderRiskSeverity,
    reason: string
  ): Promise<void> {
    try {
      const overdueAt = order.delivery_overdue_at ?? new Date().toISOString();
      const raised = await this.incidents.raise(order.id, {
        riskType: 'delivery_delayed',
        severity,
        overdueMinutes: Math.max(
          0,
          Math.round((Date.now() - new Date(overdueAt).getTime()) / 60000)
        ),
        dueAt: overdueAt,
        reason,
      });
      if (!raised) return;
      await this.notifications.notifyOpsOrderRisk({
        orderId: order.id,
        orderNumber: order.order_number,
        riskType: 'delivery_delayed',
        severity,
        reason,
        incidentId: raised.incident.id,
        action: await this.riskContext.load(order.id),
      });
    } catch (error: unknown) {
      this.logger.error(
        `Delivery overdue ops alert failed for ${order.id}: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }
  }

  private async claimNotice(id: string, from: number, to: number): Promise<boolean> {
    const res = await this.hasura.executeMutation<{
      update_orders: { affected_rows: number } | null;
    }>(CLAIM_NOTICE_MUTATION, {
      id,
      statuses: [...IN_DELIVERY_OVERDUE_STATUSES],
      from,
      to,
    });
    return (res?.update_orders?.affected_rows ?? 0) === 1;
  }

  private party(
    row: PartyRow | null | undefined,
    persona: 'agent' | 'business' | 'client'
  ) {
    return {
      userId: row?.user_id ?? null,
      persona,
      preferredLanguage: row?.user?.preferred_language ?? null,
    };
  }

  private async timezoneFor(
    order: OverdueOrderRow,
    zones: Map<string, Promise<string>>
  ): Promise<string> {
    const country =
      order.business_location?.address?.country ||
      order.delivery_address?.country ||
      'GA';
    let zone = zones.get(country);
    if (!zone) {
      zone = this.deliveryConfig.getTimezone(country).catch(() => '');
      zones.set(country, zone);
    }
    return resolveCleanupTimezone(order, await zone);
  }
}

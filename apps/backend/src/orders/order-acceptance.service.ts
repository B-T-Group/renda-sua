import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import { DateTime } from 'luxon';
import {
  getDayHours,
  getDayNameForIndex,
  isSlotFullyWithinHours,
  isTimeOfDayWithinHours,
  normalizeOperatingHours,
  type DayName,
} from '../common/operating-hours.util';
import { restaurantHoursUsable } from '../food/restaurant-hours.util';
import type { Configuration } from '../config/configuration';
import { DeliveryConfigService } from '../delivery-configs/delivery-configs.service';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { MerchantLifecycleService } from '../merchant-lifecycle/merchant-lifecycle.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  DEFAULT_USER_TIMEZONE,
  isValidIanaTimezone,
  parseCalendarDatePartsFromPreferredDate,
  timezoneFromAddressCountryCode,
} from '../users/user-timezone.util';
import { OrderSystemJobsService } from './order-system-jobs.service';
import { OrderRiskMonitorService } from './order-risk-monitor.service';
import { OrderEventsService } from './order-events.service';
import { FulfillmentPromiseService } from './fulfillment-promise.service';
import {
  ACTIVATION_LEAD_MINUTES_ALLOWED,
  CONFIRMABLE_ACCEPTANCE_STATES,
  type OrderAcceptanceState,
  type PendingAcceptanceOrder,
  type ReliabilityTier,
} from './order-acceptance.types';
import {
  buildBusySlaPatch,
  busySnoozeCutoffIso,
  DEFAULT_BUSY_INTERRUPT_SNOOZE_MINUTES,
  isDeadlineInFuture,
  remainingWaitSeconds,
  type BusySlaPatch,
} from './order-acceptance-busy.util';
import {
  firstReminderWaitSeconds,
  planAcceptanceReminder,
} from './order-acceptance-reminder.util';
import { WaitAndExecuteScheduleService } from './wait-and-execute-schedule.service';
import { FoodOrdersService } from '../food/food-orders.service';
import { CatalogCacheService } from '../catalog-cache/catalog-cache.service';
import { capAcceptanceTimeoutForFood } from '../food/food-acceptance-timeout.util';
import {
  actionableAcceptanceCountQuery,
  mapPendingAcceptance,
  pendingAcceptanceQuery,
  type PendingAcceptanceResult,
} from './pending-acceptance.query';

interface SlaOrder {
  id: string;
  order_number: string;
  current_status: string;
  acceptance_state: string | null;
  acceptance_deadline_at?: string | null;
  grace_deadline_at?: string | null;
  business_id: string;
  business_location_id?: string | null;
  estimated_prep_minutes?: number | null;
  acceptance_activates_at?: string | null;
  busy_extra_prep_minutes?: number | null;
  updated_at?: string | null;
  client?: {
    user_id?: string;
    user?: {
      first_name?: string | null;
      last_name?: string | null;
      email?: string | null;
      phone_number?: string | null;
      preferred_language?: string | null;
      timezone?: string | null;
    } | null;
  } | null;
  business?: {
    user_id?: string;
    name?: string;
    user?: {
      preferred_language?: string | null;
      email?: string | null;
    } | null;
  } | null;
  business_location?: { address?: { country?: string | null } | null } | null;
  delivery_address?: { country?: string | null } | null;
  delivery_time_windows?: Array<{
    preferred_date?: string | null;
    time_slot_start?: string | null;
    time_slot_end?: string | null;
    is_confirmed?: boolean | null;
  }> | null;
}

@Injectable()
export class OrderAcceptanceService {
  private readonly logger = new Logger(OrderAcceptanceService.name);

  constructor(
    private readonly hasura: HasuraSystemService,
    private readonly configService: ConfigService<Configuration>,
    private readonly waitAndExecute: WaitAndExecuteScheduleService,
    private readonly orderSystemJobs: OrderSystemJobsService,
    private readonly notifications: NotificationsService,
    private readonly deliveryConfigService: DeliveryConfigService,
    private readonly merchantLifecycleService: MerchantLifecycleService,
    private readonly fulfillmentPromiseService: FulfillmentPromiseService,
    private readonly riskMonitor: OrderRiskMonitorService,
    private readonly foodOrdersService: FoodOrdersService,
    private readonly orderEvents: OrderEventsService,
    private readonly catalogCache: CatalogCacheService
  ) {}

  private orderConfig(): Configuration['order'] {
    return this.configService.get('order') as Configuration['order'];
  }

  async startAcceptanceSla(orderId: string): Promise<void> {
    const order = await this.fetchOrderForSla(orderId);
    if (!order || order.current_status !== 'pending') return;
    if (order.acceptance_state === 'accepted') return;
    if (order.acceptance_state === 'awaiting_acceptance') return;
    if (order.acceptance_state === 'scheduled') return;

    const timing = await this.getBusinessTiming(order.business_id);
    const prep = timing.defaultEstimatedPrepMinutes;
    const activationAt = await this.computeActivationAt(order, prep, timing);
    if (!activationAt || activationAt.getTime() <= Date.now()) {
      const timeoutSeconds = activationAt
        ? timing.futureTimeoutSeconds
        : timing.asapTimeoutSeconds;
      await this.beginActiveAcceptanceSla(order, prep, timeoutSeconds);
      await this.fulfillmentPromiseService.persistForOrder(orderId);
      return;
    }
    await this.beginScheduledAcceptance(order, prep, activationAt);
    await this.fulfillmentPromiseService.persistForOrder(orderId);
  }

  async activateAcceptanceSla(
    orderId: string
  ): Promise<{ success: boolean; skipped?: boolean }> {
    const order = await this.fetchOrderForSla(orderId);
    if (!order || order.current_status !== 'pending') {
      return { success: true, skipped: true };
    }
    if (order.acceptance_state !== 'scheduled') {
      return { success: true, skipped: true };
    }
    const timing = await this.getBusinessTiming(order.business_id);
    const prep =
      order.estimated_prep_minutes ?? timing.defaultEstimatedPrepMinutes;
    await this.beginActiveAcceptanceSla(
      order,
      prep,
      timing.futureTimeoutSeconds,
      true
    );
    return { success: true };
  }

  async onAcceptanceDeadline(orderId: string): Promise<{ success: boolean; skipped?: boolean }> {
    const order = await this.fetchOrderForSla(orderId);
    if (!order || !this.isPendingAwaiting(order)) {
      return { success: true, skipped: true };
    }
    if (isDeadlineInFuture(order.acceptance_deadline_at)) {
      await this.rescheduleIfFuture(
        'order.acceptance_deadline',
        orderId,
        order.acceptance_deadline_at
      );
      return { success: true, skipped: true };
    }
    const graceSec = this.orderConfig().acceptanceGraceSeconds;
    await this.persistGraceWindow(orderId, graceSec);

    await this.notifyEscalation(order);
    // Grace is the last window before auto-decline refunds the client, so ops is
    // pulled in now instead of after the order has already been cancelled.
    await this.riskMonitor.evaluateOrderById(orderId);
    await this.waitAndExecute.scheduleAcceptanceTimeout(
      'order.acceptance_grace_deadline',
      { order_id: orderId },
      graceSec
    );
    return { success: true };
  }

  /** no_response → grace in one step: escalate + start the grace window. */
  private async persistGraceWindow(
    orderId: string,
    graceSec: number
  ): Promise<void> {
    const graceDeadline = new Date(Date.now() + graceSec * 1000).toISOString();
    await this.hasura.executeMutation(
      `mutation EscalateAcceptance($id: uuid!, $grace: timestamptz!) {
        update_orders_by_pk(
          pk_columns: { id: $id }
          _set: {
            acceptance_state: grace
            grace_deadline_at: $grace
            updated_at: "now()"
          }
        ) { id }
      }`,
      { id: orderId, grace: graceDeadline }
    );
  }

  async onGraceDeadline(orderId: string): Promise<{ success: boolean; skipped?: boolean }> {
    const order = await this.fetchOrderForSla(orderId);
    if (!order || order.current_status !== 'pending') {
      return { success: true, skipped: true };
    }
    const state = order.acceptance_state as OrderAcceptanceState | null;
    if (state !== 'no_response' && state !== 'grace') {
      return { success: true, skipped: true };
    }
    if (isDeadlineInFuture(order.grace_deadline_at)) {
      await this.rescheduleIfFuture(
        'order.acceptance_grace_deadline',
        orderId,
        order.grace_deadline_at
      );
      return { success: true, skipped: true };
    }

    const declined =
      await this.orderSystemJobs.autoDeclineUnacceptedOrderAsSystem(orderId);
    if (!declined) {
      return { success: true, skipped: true };
    }
    await this.recordAutoDecline(order.business_id, orderId);
    return { success: true };
  }

  async markAccepted(orderId: string, businessId: string, createdAt: string): Promise<void> {
    const acceptedAt = new Date().toISOString();
    await this.hasura.executeMutation(
      `mutation MarkAccepted($id: uuid!, $at: timestamptz!) {
        update_orders_by_pk(
          pk_columns: { id: $id }
          _set: {
            acceptance_state: accepted
            accepted_at: $at
            acceptance_activates_at: null
            acceptance_deadline_at: null
            grace_deadline_at: null
            updated_at: $at
          }
        ) { id }
      }`,
      { id: orderId, at: acceptedAt }
    );
    const latencyMs = Math.max(
      0,
      new Date(acceptedAt).getTime() - new Date(createdAt).getTime()
    );
    await this.bumpAcceptedCounters(businessId, latencyMs);
  }

  assertConfirmableAcceptance(order: {
    current_status: string;
    acceptance_state?: string | null;
  }): void {
    if (order.current_status !== 'pending') {
      throw new HttpException(
        `Cannot confirm order in ${order.current_status} status`,
        HttpStatus.BAD_REQUEST
      );
    }
    const state = (order.acceptance_state ||
      'awaiting_acceptance') as OrderAcceptanceState;
    if (!CONFIRMABLE_ACCEPTANCE_STATES.includes(state)) {
      throw new HttpException(
        'Order is no longer awaiting merchant acceptance',
        HttpStatus.CONFLICT
      );
    }
  }

  /**
   * @param auth.userId owner or delegate user id
   * @param auth.asDelegateLocationId when set, user must manage that location
   * @param auth.locationAlertAuthorized till-phone path already verified
   */
  async markBusy(
    orderId: string,
    auth:
      | string
      | {
          userId: string;
          asDelegateLocationId?: string;
          locationAlertAuthorized?: boolean;
        }
  ): Promise<{
    success: boolean;
    order: PendingAcceptanceOrder;
    message: string;
    snoozeUntil: string;
  }> {
    const authObj = typeof auth === 'string' ? { userId: auth } : auth;
    const order = await this.loadBusyOrder(orderId, authObj);
    const cfg = this.orderConfig();
    const previousExtra = order.busy_extra_prep_minutes || 0;
    const nextExtra = this.nextBusyExtraMinutes(previousExtra, cfg);
    const estimated = cfg.defaultEstimatedPrepMinutes + nextExtra;
    const patch = buildBusySlaPatch(
      order,
      cfg.busyInterruptSnoozeMinutes || DEFAULT_BUSY_INTERRUPT_SNOOZE_MINUTES
    );
    const updated = await this.persistMarkBusy(orderId, nextExtra, estimated, patch);
    await this.afterMarkBusy(orderId, order, estimated, nextExtra - previousExtra, patch);
    return {
      success: true,
      order: updated,
      message: 'Customer notified of higher demand',
      snoozeUntil: patch.snoozeUntil,
    };
  }

  private nextBusyExtraMinutes(
    previousExtra: number,
    cfg: Configuration['order']
  ): number {
    return Math.min(
      cfg.busyExtraPrepCapMinutes,
      previousExtra + cfg.busyExtraPrepMinutes
    );
  }

  private async loadBusyOrder(
    orderId: string,
    auth: {
      userId: string;
      asDelegateLocationId?: string;
      locationAlertAuthorized?: boolean;
    }
  ): Promise<PendingAcceptanceOrder> {
    const order = await this.fetchPendingAcceptanceDetail(orderId);
    if (!order) throw new HttpException('Order not found', HttpStatus.NOT_FOUND);
    await this.assertCanMarkBusy(order, auth);
    this.assertConfirmableAcceptance(order);
    if (order.acceptance_state === 'scheduled') {
      throw new HttpException(
        'Busy is only available after the confirmation timer has started',
        HttpStatus.BAD_REQUEST
      );
    }
    return order;
  }

  private async assertCanMarkBusy(
    order: PendingAcceptanceOrder & { business_location_id?: string | null },
    auth: {
      userId: string;
      asDelegateLocationId?: string;
      locationAlertAuthorized?: boolean;
    }
  ): Promise<void> {
    if (auth.locationAlertAuthorized) {
      if (
        auth.asDelegateLocationId &&
        order.business_location_id &&
        auth.asDelegateLocationId !== order.business_location_id
      ) {
        throw new HttpException('Unauthorized', HttpStatus.FORBIDDEN);
      }
      return;
    }
    if (auth.asDelegateLocationId) {
      await this.assertDelegateCanManageLocation(
        auth.userId,
        auth.asDelegateLocationId,
        order
      );
      return;
    }
    await this.assertBusinessOwnsOrder(order.business_id, auth.userId);
  }

  private async assertDelegateCanManageLocation(
    userId: string,
    locationId: string,
    order: PendingAcceptanceOrder & { business_location_id?: string | null }
  ): Promise<void> {
    if (order.business_location_id && order.business_location_id !== locationId) {
      throw new HttpException('Unauthorized', HttpStatus.FORBIDDEN);
    }
    const res = await this.hasura.executeQuery<{
      location_delegations: Array<{
        role?: {
          role_permissions?: Array<{ permission?: { key?: string } | null }>;
        } | null;
      }>;
    }>(
      `query BusyDelegate($uid: uuid!, $lid: uuid!) {
        location_delegations(
          where: {
            user_id: { _eq: $uid }
            business_location_id: { _eq: $lid }
            status: { _eq: "active" }
          }
          limit: 1
        ) {
          role { role_permissions { permission { key } } }
        }
      }`,
      { uid: userId, lid: locationId }
    );
    const row = res.location_delegations?.[0];
    const canManage = (row?.role?.role_permissions ?? []).some(
      (rp) => rp.permission?.key === 'delegation.orders.manage'
    );
    if (!canManage) {
      throw new HttpException('Unauthorized', HttpStatus.FORBIDDEN);
    }
  }

  private async persistMarkBusy(
    orderId: string,
    extra: number,
    prep: number,
    patch: BusySlaPatch
  ): Promise<PendingAcceptanceOrder> {
    const updated = await this.hasura.executeMutation(
      `mutation MarkBusy(
        $id: uuid!, $extra: Int!, $prep: Int!,
        $deadline: timestamptz, $grace: timestamptz
      ) {
        update_orders_by_pk(
          pk_columns: { id: $id }
          _set: {
            busy_extra_prep_minutes: $extra
            estimated_prep_minutes: $prep
            acceptance_deadline_at: $deadline
            grace_deadline_at: $grace
            updated_at: "now()"
          }
        ) {
          id order_number acceptance_state acceptance_deadline_at
          grace_deadline_at busy_extra_prep_minutes estimated_prep_minutes
          current_status created_at total_amount currency business_id
        }
      }`,
      {
        id: orderId,
        extra,
        prep,
        deadline: patch.acceptanceDeadlineAt,
        grace: patch.graceDeadlineAt,
      }
    );
    return updated.update_orders_by_pk;
  }

  private async afterMarkBusy(
    orderId: string,
    order: PendingAcceptanceOrder,
    estimated: number,
    extraDelta: number,
    patch: BusySlaPatch
  ): Promise<void> {
    await this.rescheduleBusySla(orderId, patch);
    await this.notifyClientBusy(order, estimated);
    await this.fulfillmentPromiseService.persistForOrder(orderId, {
      extendPrepMinutes: Math.max(0, extraDelta),
    });
  }

  private async rescheduleBusySla(
    orderId: string,
    patch: BusySlaPatch
  ): Promise<void> {
    if (!patch.rescheduleEvent) return;
    await this.waitAndExecute.scheduleAcceptanceTimeout(
      patch.rescheduleEvent,
      { order_id: orderId },
      patch.waitSeconds
    );
  }

  private async rescheduleIfFuture(
    event: 'order.acceptance_deadline' | 'order.acceptance_grace_deadline',
    orderId: string,
    deadlineIso: string | null | undefined
  ): Promise<void> {
    if (!deadlineIso || !isDeadlineInFuture(deadlineIso)) return;
    await this.waitAndExecute.scheduleAcceptanceTimeout(
      event,
      { order_id: orderId },
      remainingWaitSeconds(deadlineIso)
    );
  }

  async getPendingAcceptanceForBusiness(
    businessId: string
  ): Promise<PendingAcceptanceResult> {
    return this.queryPendingAcceptance({ businessId });
  }

  async getPendingAcceptanceForLocation(
    businessId: string,
    locationId: string
  ): Promise<PendingAcceptanceResult> {
    return this.queryPendingAcceptance({ businessId, locationId });
  }

  private async queryPendingAcceptance(params: {
    businessId: string;
    locationId?: string;
  }): Promise<PendingAcceptanceResult> {
    const snoozeCutoff = this.pendingSnoozeCutoff();
    const includeLocation = !!params.locationId;
    const res = await this.hasura.executeQuery(
      pendingAcceptanceQuery(includeLocation),
      this.pendingQueryVars(params, snoozeCutoff)
    );
    return mapPendingAcceptance(res);
  }

  private pendingSnoozeCutoff(): string {
    return busySnoozeCutoffIso(
      this.orderConfig().busyInterruptSnoozeMinutes ||
        DEFAULT_BUSY_INTERRUPT_SNOOZE_MINUTES
    );
  }

  private pendingQueryVars(
    params: { businessId: string; locationId?: string },
    snoozeCutoff: string
  ): { bid: string; lid?: string; snoozeCutoff: string } {
    if (!params.locationId) {
      return { bid: params.businessId, snoozeCutoff };
    }
    return {
      bid: params.businessId,
      lid: params.locationId,
      snoozeCutoff,
    };
  }

  private async safeAcceptanceCount(businessId: string): Promise<number> {
    try {
      return await this.countActionableAcceptance(businessId);
    } catch (error: any) {
      this.logger.warn(`acceptance count failed: ${error?.message ?? error}`);
      return 1;
    }
  }

  private async countActionableAcceptance(businessId: string): Promise<number> {
    const res = await this.hasura.executeQuery<{
      orders_aggregate?: { aggregate?: { count?: number | null } | null };
    }>(actionableAcceptanceCountQuery(), {
      bid: businessId,
      snoozeCutoff: this.pendingSnoozeCutoff(),
    });
    return res.orders_aggregate?.aggregate?.count ?? 0;
  }

  async recordMerchantCancelOfPending(businessId: string): Promise<void> {
    await this.hasura.executeMutation(
      `mutation BumpMerchantCancel($id: uuid!) {
        update_businesses_by_pk(
          pk_columns: { id: $id }
          _inc: { orders_merchant_cancelled_count: 1 }
          _set: { updated_at: "now()" }
        ) { id }
      }`,
      { id: businessId }
    );
    await this.recomputeReliability(businessId);
  }

  private mapReliabilityRow(b: {
    id: string;
    name?: string | null;
    orders_accepted_count?: number | null;
    orders_auto_declined_count?: number | null;
    orders_merchant_cancelled_count?: number | null;
    acceptance_latency_sum_ms?: number | null;
    reliability_score?: number | null;
    reliability_tier?: string | null;
    auto_decline_rolling_30d?: number | null;
    acceptance_timeout_seconds?: number | null;
    accepting_orders?: boolean | null;
    paused_until?: string | null;
    lifecycle_status?: string | null;
    user?: {
      id?: string;
      email?: string | null;
      phone_number?: string | null;
      first_name?: string | null;
      last_name?: string | null;
    } | null;
  }) {
    const accepted = b.orders_accepted_count || 0;
    const auto = b.orders_auto_declined_count || 0;
    const cancelled = b.orders_merchant_cancelled_count || 0;
    const denom = accepted + auto + cancelled;
    const avgSec =
      accepted > 0
        ? Math.round((b.acceptance_latency_sum_ms || 0) / accepted / 1000)
        : null;
    return {
      ...b,
      acceptanceRatePct: denom ? Math.round((accepted / denom) * 1000) / 10 : 100,
      autoDeclineRatePct: denom ? Math.round((auto / denom) * 1000) / 10 : 0,
      merchantCancelRatePct: denom
        ? Math.round((cancelled / denom) * 1000) / 10
        : 0,
      averageAcceptanceSeconds: avgSec,
    };
  }

  async getReliability(businessId: string) {
    const res = await this.hasura.executeQuery(
      `query BizReliability($id: uuid!) {
        businesses_by_pk(id: $id) {
          id name
          orders_accepted_count
          orders_auto_declined_count
          orders_merchant_cancelled_count
          acceptance_latency_sum_ms
          reliability_score
          reliability_tier
          auto_decline_rolling_30d
          acceptance_timeout_seconds
          accepting_orders
          paused_until
        }
      }`,
      { id: businessId }
    );
    const b = res.businesses_by_pk;
    if (!b) throw new HttpException('Business not found', HttpStatus.NOT_FOUND);
    return this.mapReliabilityRow(b);
  }

  async listLeastReliableBusinesses(params: {
    limit?: number;
    tier?: string;
    minAutoDeclines30d?: number;
    geoWhere?: Record<string, unknown> | null;
  }) {
    const limit = Math.min(Math.max(params.limit ?? 25, 1), 100);
    const where: Record<string, unknown> = params.geoWhere ?? {};
    if (params.tier?.trim()) {
      where.reliability_tier = { _eq: params.tier.trim() };
    }
    if (
      params.minAutoDeclines30d != null &&
      Number.isFinite(params.minAutoDeclines30d)
    ) {
      where.auto_decline_rolling_30d = {
        _gte: Math.max(0, Math.floor(params.minAutoDeclines30d)),
      };
    }

    const res = await this.hasura.executeQuery(
      `query LeastReliableBusinesses($where: businesses_bool_exp!, $limit: Int!) {
        businesses(
          where: $where
          order_by: [
            { reliability_score: asc_nulls_last }
            { auto_decline_rolling_30d: desc }
          ]
          limit: $limit
        ) {
          id name
          lifecycle_status
          orders_accepted_count
          orders_auto_declined_count
          orders_merchant_cancelled_count
          acceptance_latency_sum_ms
          reliability_score
          reliability_tier
          auto_decline_rolling_30d
          acceptance_timeout_seconds
          accepting_orders
          paused_until
          user {
            id
            email
            phone_number
            first_name
            last_name
          }
        }
      }`,
      { where, limit }
    );
    const rows = (res.businesses || []) as Array<{
      id: string;
      auto_decline_rolling_30d?: number | null;
    }>;
    const businesses = await Promise.all(
      rows.map(async (row) => {
        const rolling = await this.refreshRollingAutoDeclines(row.id).catch(
          () => row.auto_decline_rolling_30d ?? 0
        );
        return this.mapReliabilityRow({
          ...row,
          auto_decline_rolling_30d: rolling,
        });
      })
    );
    return { businesses };
  }

  async pauseBusiness(
    businessId: string,
    duration: '15m' | '1h' | 'until_tomorrow' | 'indefinite'
  ): Promise<void> {
    const pausedUntil = this.resolvePauseUntil(duration);
    await this.hasura.executeMutation(
      `mutation PauseBiz($id: uuid!, $until: timestamptz) {
        update_businesses_by_pk(
          pk_columns: { id: $id }
          _set: {
            accepting_orders: false
            paused_until: $until
            updated_at: "now()"
          }
        ) { id }
      }`,
      { id: businessId, until: pausedUntil }
    );
  }

  async resumeBusiness(businessId: string): Promise<void> {
    await this.hasura.executeMutation(
      `mutation ResumeBiz($id: uuid!) {
        update_businesses_by_pk(
          pk_columns: { id: $id }
          _set: {
            accepting_orders: true
            paused_until: null
            updated_at: "now()"
          }
        ) { id }
      }`,
      { id: businessId }
    );
  }

  async getLocationAvailability(locationId: string): Promise<{
    location_id: string;
    accepting_orders: boolean;
    paused_until: string | null;
    business_accepting_orders: boolean;
    business_paused_until: string | null;
    effective_accepting: boolean;
  }> {
    const loc = await this.loadLocationPause(locationId);
    const businessAccepting = await this.isBusinessAcceptingOrders(loc.business_id);
    const locationAccepting = await this.isLocationRowAccepting(locationId, loc);
    const business = await this.loadBusinessPause(loc.business_id);
    return {
      location_id: locationId,
      accepting_orders: locationAccepting,
      paused_until: locationAccepting ? null : loc.paused_until,
      business_accepting_orders: businessAccepting,
      business_paused_until: businessAccepting ? null : business.paused_until,
      effective_accepting: businessAccepting && locationAccepting,
    };
  }

  async pauseLocation(
    locationId: string,
    duration: '15m' | '1h' | 'until_tomorrow' | 'indefinite'
  ): Promise<void> {
    const loc = await this.loadLocationPause(locationId);
    const zone = timezoneFromAddressCountryCode(loc.country ?? '');
    const pausedUntil = this.resolvePauseUntil(duration, zone);
    await this.hasura.executeMutation(
      `mutation PauseLoc($id: uuid!, $until: timestamptz) {
        update_business_locations_by_pk(
          pk_columns: { id: $id }
          _set: { accepting_orders: false, paused_until: $until, updated_at: "now()" }
        ) { id }
      }`,
      { id: locationId, until: pausedUntil }
    );
    await this.invalidateCatalog();
  }

  async resumeLocation(locationId: string): Promise<void> {
    await this.loadLocationPause(locationId);
    await this.hasura.executeMutation(
      `mutation ResumeLoc($id: uuid!) {
        update_business_locations_by_pk(
          pk_columns: { id: $id }
          _set: { accepting_orders: true, paused_until: null, updated_at: "now()" }
        ) { id }
      }`,
      { id: locationId }
    );
    await this.invalidateCatalog();
  }

  async isLocationAcceptingOrders(locationId: string): Promise<boolean> {
    const loc = await this.loadLocationPause(locationId);
    if (!(await this.isBusinessAcceptingOrders(loc.business_id))) return false;
    return this.isLocationRowAccepting(locationId, loc);
  }

  async isBusinessAcceptingOrders(businessId: string): Promise<boolean> {
    const res = await this.hasura.executeQuery(
      `query BizAccepting($id: uuid!) {
        businesses_by_pk(id: $id) {
          can_accept_orders
          accepting_orders
          paused_until
          lifecycle_status
        }
      }`,
      { id: businessId }
    );
    const b = res.businesses_by_pk;
    if (!b) return false;
    if (!b.can_accept_orders || b.lifecycle_status === 'suspended') return false;
    if (b.paused_until) {
      const until = new Date(b.paused_until).getTime();
      if (Date.now() < until) return false;
      if (!b.accepting_orders) {
        await this.resumeBusiness(businessId);
        return true;
      }
    }
    return !!b.accepting_orders;
  }

  async updateLocationHours(
    locationId: string,
    businessId: string,
    operatingHours: Record<string, unknown>
  ): Promise<void> {
    const res = await this.hasura.executeQuery(
      `query Loc($id: uuid!) {
        business_locations_by_pk(id: $id) { id business_id is_restaurant }
      }`,
      { id: locationId }
    );
    const loc = res.business_locations_by_pk;
    if (!loc || loc.business_id !== businessId) {
      throw new HttpException('Location not found', HttpStatus.NOT_FOUND);
    }
    if (loc.is_restaurant === true && !restaurantHoursUsable(operatingHours)) {
      throw new HttpException(
        'Restaurant hours must include at least one open day with valid times',
        HttpStatus.BAD_REQUEST
      );
    }
    await this.hasura.executeMutation(
      `mutation SetHours($id: uuid!, $hours: jsonb!) {
        update_business_locations_by_pk(
          pk_columns: { id: $id }
          _set: { operating_hours: $hours, hours_confirmed: true, updated_at: "now()" }
        ) { id }
      }`,
      { id: locationId, hours: operatingHours }
    );
  }

  isWithinOperatingHours(
    operatingHours: unknown,
    now = new Date()
  ): boolean {
    const normalized = normalizeOperatingHours(operatingHours);
    if (!normalized) return true;
    const dayName = getDayNameForIndex(now.getDay());
    const dayHours = getDayHours(normalized, dayName);
    const minutesSinceMidnight = now.getHours() * 60 + now.getMinutes();
    return isTimeOfDayWithinHours(dayHours, minutesSinceMidnight);
  }

  /**
   * Whether a calendar date + slot [start, end) falls fully within operating hours.
   * `preferredDate` is YYYY-MM-DD (timezone-independent day-of-week).
   */
  isSlotWithinOperatingHours(
    operatingHours: unknown,
    preferredDate: string,
    slotStartTime: string,
    slotEndTime: string
  ): boolean {
    const normalized = normalizeOperatingHours(operatingHours);
    if (!normalized) return true;
    const dayName = this.getDayNameForCalendarDate(preferredDate);
    const dayHours = getDayHours(normalized, dayName);
    return isSlotFullyWithinHours(dayHours, slotStartTime, slotEndTime);
  }

  getDayNameForCalendarDate(preferredDate: string): DayName {
    const [year, month, day] = preferredDate.split('-').map(Number);
    return getDayNameForIndex(new Date(year, month - 1, day).getDay());
  }

  async fetchDeliverySlotTimes(
    slotId: string
  ): Promise<{ start_time: string; end_time: string } | null> {
    const res = await this.hasura.executeQuery(
      `query SlotTimes($id: uuid!) {
        delivery_time_slots_by_pk(id: $id) {
          start_time
          end_time
          is_active
        }
      }`,
      { id: slotId }
    );
    const slot = res.delivery_time_slots_by_pk;
    if (!slot?.is_active || !slot.start_time || !slot.end_time) return null;
    return { start_time: slot.start_time, end_time: slot.end_time };
  }

  @Cron(CronExpression.EVERY_MINUTE)
  async reconcileAcceptanceDeadlines(): Promise<void> {
    try {
      await this.reconcileDueActivations();
      await this.reconcileExpiredAcceptances();
      await this.reconcileExpiredGraces();
      await this.clearExpiredPauses();
    } catch (error: any) {
      this.logger.error(`Acceptance reconciler failed: ${error?.message}`);
    }
  }

  private async reconcileDueActivations(): Promise<void> {
    const res = await this.hasura.executeQuery(
      `query DueActivation($now: timestamptz!) {
        orders(
          where: {
            current_status: { _eq: pending }
            acceptance_state: { _eq: scheduled }
            acceptance_activates_at: { _lte: $now }
          }
          limit: 25
        ) { id }
      }`,
      { now: new Date().toISOString() }
    );
    for (const row of res.orders || []) {
      try {
        await this.activateAcceptanceSla(row.id);
      } catch (err: any) {
        this.logger.warn(`reconcileDueActivations: failed to activate order ${row.id}: ${err?.message}`);
      }
    }
  }

  private async reconcileExpiredAcceptances(): Promise<void> {
    const res = await this.hasura.executeQuery(
      `query ExpiredAccept($now: timestamptz!) {
        orders(
          where: {
            current_status: { _eq: pending }
            acceptance_state: { _eq: awaiting_acceptance }
            acceptance_deadline_at: { _lte: $now }
          }
          limit: 25
        ) { id }
      }`,
      { now: new Date().toISOString() }
    );
    for (const row of res.orders || []) {
      await this.onAcceptanceDeadline(row.id);
    }
  }

  private async reconcileExpiredGraces(): Promise<void> {
    const res = await this.hasura.executeQuery(
      `query ExpiredGrace($now: timestamptz!) {
        orders(
          where: {
            current_status: { _eq: pending }
            acceptance_state: { _in: [no_response, grace] }
            grace_deadline_at: { _lte: $now }
          }
          limit: 25
        ) { id }
      }`,
      { now: new Date().toISOString() }
    );
    for (const row of res.orders || []) {
      await this.onGraceDeadline(row.id);
    }
  }

  private async clearExpiredPauses(): Promise<void> {
    const now = new Date().toISOString();
    const bizCleared = await this.hasura.executeMutation<{
      update_businesses: { affected_rows: number };
    }>(
      `mutation ClearPauses($now: timestamptz!) {
        update_businesses(
          where: {
            accepting_orders: { _eq: false }
            paused_until: { _lte: $now }
          }
          _set: { accepting_orders: true, paused_until: null, updated_at: "now()" }
        ) { affected_rows }
      }`,
      { now }
    );
    const cleared = await this.hasura.executeMutation<{
      update_business_locations: { affected_rows: number };
    }>(
      `mutation ClearLocPauses($now: timestamptz!) {
        update_business_locations(
          where: {
            accepting_orders: { _eq: false }
            paused_until: { _lte: $now }
          }
          _set: { accepting_orders: true, paused_until: null, updated_at: "now()" }
        ) { affected_rows }
      }`,
      { now }
    );
    if (
      (cleared.update_business_locations?.affected_rows ?? 0) > 0 ||
      (bizCleared.update_businesses?.affected_rows ?? 0) > 0
    ) {
      await this.invalidateCatalog();
    }
  }

  private resolvePauseUntil(
    duration: '15m' | '1h' | 'until_tomorrow' | 'indefinite',
    timeZone?: string
  ): string | null {
    if (duration === 'indefinite') return null;
    if (duration === '15m') {
      return DateTime.now().plus({ minutes: 15 }).toUTC().toISO();
    }
    if (duration === '1h') {
      return DateTime.now().plus({ hours: 1 }).toUTC().toISO();
    }
    const zone = timeZone && isValidIanaTimezone(timeZone) ? timeZone : undefined;
    if (zone) {
      return DateTime.now().setZone(zone).plus({ days: 1 }).startOf('day').toUTC().toISO();
    }
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(0, 0, 0, 0);
    return tomorrow.toISOString();
  }

  private async loadLocationPause(locationId: string): Promise<{
    business_id: string;
    accepting_orders: boolean;
    paused_until: string | null;
    country: string | null;
  }> {
    const res = await this.hasura.executeQuery<{
      business_locations_by_pk: {
        business_id: string;
        accepting_orders: boolean;
        paused_until: string | null;
        address: { country: string | null } | null;
      } | null;
    }>(
      `query LocPause($id: uuid!) {
        business_locations_by_pk(id: $id) {
          business_id accepting_orders paused_until
          address { country }
        }
      }`,
      { id: locationId }
    );
    const loc = res.business_locations_by_pk;
    if (!loc) throw new HttpException('Location not found', HttpStatus.NOT_FOUND);
    return {
      business_id: loc.business_id,
      accepting_orders: loc.accepting_orders !== false,
      paused_until: loc.paused_until,
      country: loc.address?.country ?? null,
    };
  }

  private async loadBusinessPause(businessId: string): Promise<{
    paused_until: string | null;
  }> {
    const res = await this.hasura.executeQuery<{
      businesses_by_pk: { paused_until: string | null } | null;
    }>(
      `query BizPauseUntil($id: uuid!) {
        businesses_by_pk(id: $id) { paused_until }
      }`,
      { id: businessId }
    );
    return { paused_until: res.businesses_by_pk?.paused_until ?? null };
  }

  private async isLocationRowAccepting(
    locationId: string,
    loc: { accepting_orders: boolean; paused_until: string | null }
  ): Promise<boolean> {
    if (loc.paused_until) {
      const until = new Date(loc.paused_until).getTime();
      if (Date.now() < until) return false;
      if (!loc.accepting_orders) {
        await this.resumeLocation(locationId);
        return true;
      }
    }
    return loc.accepting_orders !== false;
  }

  private async invalidateCatalog(): Promise<void> {
    try {
      await this.catalogCache.incrementGeneration('global');
    } catch (error: any) {
      this.logger.warn(`Catalog cache invalidate failed: ${error?.message}`);
    }
  }

  private isPendingAwaiting(
    order: { current_status: string; acceptance_state?: string | null } | null
  ): boolean {
    return (
      !!order &&
      order.current_status === 'pending' &&
      order.acceptance_state === 'awaiting_acceptance'
    );
  }

  async getAcceptanceTimeoutSeconds(businessId: string): Promise<number> {
    const timing = await this.getBusinessTiming(businessId);
    return timing.asapTimeoutSeconds;
  }

  async getOrderTiming(businessId: string) {
    const timing = await this.getBusinessTiming(businessId);
    const cfg = this.orderConfig();
    return {
      acceptance_timeout_seconds: timing.raw.acceptance_timeout_seconds,
      future_acceptance_timeout_seconds:
        timing.raw.future_acceptance_timeout_seconds,
      order_activation_lead_minutes: timing.raw.order_activation_lead_minutes,
      default_estimated_prep_minutes: timing.raw.default_estimated_prep_minutes,
      effective: {
        acceptance_timeout_seconds: timing.asapTimeoutSeconds,
        future_acceptance_timeout_seconds: timing.futureTimeoutSeconds,
        order_activation_lead_minutes: timing.activationLeadMinutes,
        default_estimated_prep_minutes: timing.defaultEstimatedPrepMinutes,
      },
      defaults: {
        acceptance_timeout_seconds: cfg.acceptanceTimeoutSeconds,
        future_acceptance_timeout_seconds: cfg.futureAcceptanceTimeoutSeconds,
        order_activation_lead_minutes: cfg.orderActivationLeadMinutes,
        default_estimated_prep_minutes: cfg.defaultEstimatedPrepMinutes,
      },
      activation_lead_choices: [...ACTIVATION_LEAD_MINUTES_ALLOWED],
    };
  }

  async updateOrderTiming(
    businessId: string,
    body: {
      acceptance_timeout_seconds?: number | null;
      future_acceptance_timeout_seconds?: number | null;
      order_activation_lead_minutes?: number | null;
      default_estimated_prep_minutes?: number | null;
    }
  ): Promise<void> {
    const set: Record<string, number | null> = {};
    this.assignOptionalPositiveSeconds(
      set,
      'acceptance_timeout_seconds',
      body.acceptance_timeout_seconds
    );
    this.assignOptionalPositiveSeconds(
      set,
      'future_acceptance_timeout_seconds',
      body.future_acceptance_timeout_seconds
    );
    this.assignOptionalActivationLead(
      set,
      body.order_activation_lead_minutes
    );
    this.assignOptionalPositiveMinutes(
      set,
      'default_estimated_prep_minutes',
      body.default_estimated_prep_minutes
    );
    if (Object.keys(set).length === 0) {
      throw new HttpException('No timing fields provided', HttpStatus.BAD_REQUEST);
    }
    await this.hasura.executeMutation(
      `mutation UpdateOrderTiming($id: uuid!, $set: businesses_set_input!) {
        update_businesses_by_pk(pk_columns: { id: $id }, _set: $set) { id }
      }`,
      {
        id: businessId,
        set: { ...set, updated_at: new Date().toISOString() },
      }
    );
  }

  private assignOptionalPositiveSeconds(
    set: Record<string, number | null>,
    key: string,
    value: number | null | undefined
  ): void {
    if (value === undefined) return;
    if (value === null) {
      set[key] = null;
      return;
    }
    if (!Number.isFinite(value) || value < 60 || value > 3600) {
      throw new HttpException(
        `${key} must be between 60 and 3600 seconds`,
        HttpStatus.BAD_REQUEST
      );
    }
    set[key] = Math.round(value);
  }

  private assignOptionalActivationLead(
    set: Record<string, number | null>,
    value: number | null | undefined
  ): void {
    if (value === undefined) return;
    if (value === null) {
      set.order_activation_lead_minutes = null;
      return;
    }
    if (
      !(ACTIVATION_LEAD_MINUTES_ALLOWED as readonly number[]).includes(value)
    ) {
      throw new HttpException(
        'order_activation_lead_minutes must be 30, 60, or 120',
        HttpStatus.BAD_REQUEST
      );
    }
    set.order_activation_lead_minutes = value;
  }

  private assignOptionalPositiveMinutes(
    set: Record<string, number | null>,
    key: string,
    value: number | null | undefined
  ): void {
    if (value === undefined) return;
    if (value === null) {
      set[key] = null;
      return;
    }
    if (!Number.isFinite(value) || value < 5 || value > 240) {
      throw new HttpException(
        `${key} must be between 5 and 240 minutes`,
        HttpStatus.BAD_REQUEST
      );
    }
    set[key] = Math.round(value);
  }

  async getBusinessTiming(businessId: string): Promise<{
    asapTimeoutSeconds: number;
    futureTimeoutSeconds: number;
    activationLeadMinutes: number;
    defaultEstimatedPrepMinutes: number;
    raw: {
      acceptance_timeout_seconds: number | null;
      future_acceptance_timeout_seconds: number | null;
      order_activation_lead_minutes: number | null;
      default_estimated_prep_minutes: number | null;
    };
  }> {
    const cfg = this.orderConfig();
    const res = await this.hasura.executeQuery(
      `query BizTiming($id: uuid!) {
        businesses_by_pk(id: $id) {
          acceptance_timeout_seconds
          future_acceptance_timeout_seconds
          order_activation_lead_minutes
          default_estimated_prep_minutes
        }
      }`,
      { id: businessId }
    );
    const b = res.businesses_by_pk || {};
    const asap =
      typeof b.acceptance_timeout_seconds === 'number' &&
      b.acceptance_timeout_seconds > 0
        ? b.acceptance_timeout_seconds
        : cfg.acceptanceTimeoutSeconds;
    const future =
      typeof b.future_acceptance_timeout_seconds === 'number' &&
      b.future_acceptance_timeout_seconds > 0
        ? b.future_acceptance_timeout_seconds
        : cfg.futureAcceptanceTimeoutSeconds;
    const lead =
      typeof b.order_activation_lead_minutes === 'number' &&
      b.order_activation_lead_minutes > 0
        ? b.order_activation_lead_minutes
        : cfg.orderActivationLeadMinutes;
    const prep =
      typeof b.default_estimated_prep_minutes === 'number' &&
      b.default_estimated_prep_minutes > 0
        ? b.default_estimated_prep_minutes
        : cfg.defaultEstimatedPrepMinutes;
    return {
      asapTimeoutSeconds: asap,
      futureTimeoutSeconds: future,
      activationLeadMinutes: lead,
      defaultEstimatedPrepMinutes: prep,
      raw: {
        acceptance_timeout_seconds: b.acceptance_timeout_seconds ?? null,
        future_acceptance_timeout_seconds:
          b.future_acceptance_timeout_seconds ?? null,
        order_activation_lead_minutes: b.order_activation_lead_minutes ?? null,
        default_estimated_prep_minutes: b.default_estimated_prep_minutes ?? null,
      },
    };
  }

  private async beginActiveAcceptanceSla(
    order: SlaOrder,
    prep: number,
    requestedTimeoutSec: number,
    fromScheduled = false
  ): Promise<void> {
    const containsCookedFood = await this.foodOrdersService.containsCookedFood(
      order.id
    );
    const timeoutSec = capAcceptanceTimeoutForFood({
      timeoutSeconds: requestedTimeoutSec,
      containsCookedFood,
    });
    const deadline = new Date(Date.now() + timeoutSec * 1000).toISOString();
    await this.hasura.executeMutation(
      `mutation BeginActiveSla(
        $id: uuid!, $deadline: timestamptz!, $prep: Int!
      ) {
        update_orders_by_pk(
          pk_columns: { id: $id }
          _set: {
            acceptance_state: awaiting_acceptance
            acceptance_deadline_at: $deadline
            acceptance_activates_at: null
            grace_deadline_at: null
            estimated_prep_minutes: $prep
            busy_extra_prep_minutes: 0
            updated_at: "now()"
          }
        ) { id }
      }`,
      { id: order.id, deadline, prep }
    );
    await this.waitAndExecute.scheduleAcceptanceTimeout(
      'order.acceptance_deadline',
      { order_id: order.id },
      timeoutSec
    );
    await this.scheduleFirstAcceptanceReminder(
      order.id,
      timeoutSec,
      containsCookedFood
    );
    if (fromScheduled) {
      await this.notifyAcceptanceActivate(order, timeoutSec);
    }
    this.logger.log(
      `Started acceptance SLA for ${order.order_number} (${timeoutSec}s)`
    );
  }

  private async scheduleFirstAcceptanceReminder(
    orderId: string,
    timeoutSec: number,
    containsCookedFood = false
  ): Promise<void> {
    const waitSeconds = firstReminderWaitSeconds(timeoutSec, containsCookedFood);
    if (waitSeconds == null) return;
    await this.waitAndExecute.scheduleAcceptanceTimeout(
      'order.acceptance_reminder',
      { order_id: orderId },
      waitSeconds
    );
  }

  async onAcceptanceReminder(
    orderId: string
  ): Promise<{ success: boolean; skipped?: boolean; reason?: string }> {
    const order = await this.fetchOrderForSla(orderId);
    if (!order) return { success: true, skipped: true, reason: 'not_found' };
    const lastReminderAt = await this.lastAcceptanceReminderAt(orderId);
    const cfg = this.orderConfig();
    const containsCookedFood = await this.foodOrdersService.containsCookedFood(
      orderId
    );
    const plan = planAcceptanceReminder({
      currentStatus: order.current_status,
      acceptanceState: order.acceptance_state,
      acceptanceDeadlineAt: order.acceptance_deadline_at,
      busyExtraPrepMinutes: order.busy_extra_prep_minutes || 0,
      updatedAt: order.updated_at,
      snoozeMinutes:
        cfg.busyInterruptSnoozeMinutes || DEFAULT_BUSY_INTERRUPT_SNOOZE_MINUTES,
      lastReminderAt,
      containsCookedFood,
    });
    if (plan.action === 'skip') {
      return { success: true, skipped: true, reason: plan.reason };
    }
    if (plan.action === 'reschedule') {
      await this.waitAndExecute.scheduleAcceptanceTimeout(
        'order.acceptance_reminder',
        { order_id: orderId },
        plan.waitSeconds
      );
      return { success: true, skipped: true, reason: plan.reason };
    }
    await this.notifyAcceptanceReminder(order, plan.remainingSeconds);
    await this.orderEvents.recordEvent({
      orderId,
      eventType: 'acceptance_reminder_sent',
      actorType: 'system',
      payload: { remainingSeconds: plan.remainingSeconds },
    });
    if (plan.nextWaitSeconds != null) {
      await this.waitAndExecute.scheduleAcceptanceTimeout(
        'order.acceptance_reminder',
        { order_id: orderId },
        plan.nextWaitSeconds
      );
    }
    return { success: true };
  }

  private async lastAcceptanceReminderAt(
    orderId: string
  ): Promise<string | null> {
    const res = await this.hasura.executeQuery(
      `query LastAcceptanceReminder($orderId: uuid!) {
        order_events(
          where: {
            order_id: { _eq: $orderId }
            event_type: { _eq: "acceptance_reminder_sent" }
          }
          order_by: { created_at: desc }
          limit: 1
        ) { created_at }
      }`,
      { orderId }
    );
    return res.order_events?.[0]?.created_at ?? null;
  }

  private async notifyAcceptanceReminder(
    order: SlaOrder,
    remainingSeconds: number
  ): Promise<void> {
    try {
      const pendingCount = await this.safeAcceptanceCount(order.business_id);
      if (pendingCount > 1) {
        await this.notifyAcceptanceDigest(order, pendingCount);
        return;
      }
      await this.notifications.sendOrderAcceptanceReminderPush({
        businessUserId: order.business?.user_id,
        orderId: order.id,
        orderNumber: order.order_number,
        preferredLanguage: order.business?.user?.preferred_language,
        remainingSeconds,
        businessLocationId: order.business_location_id,
      });
    } catch (error: any) {
      this.logger.error(`Acceptance reminder notify failed: ${error?.message}`);
    }
  }

  private async notifyAcceptanceDigest(
    order: SlaOrder,
    pendingCount: number
  ): Promise<void> {
    await this.notifications.sendPendingAcceptanceDigestPush({
      businessId: order.business_id,
      businessUserId: order.business?.user_id,
      orderId: order.id,
      preferredLanguage: order.business?.user?.preferred_language,
      businessLocationId: order.business_location_id,
      count: pendingCount,
    });
  }

  private async beginScheduledAcceptance(
    order: SlaOrder,
    prep: number,
    activationAt: Date
  ): Promise<void> {
    await this.hasura.executeMutation(
      `mutation BeginScheduledSla(
        $id: uuid!, $activates: timestamptz!, $prep: Int!
      ) {
        update_orders_by_pk(
          pk_columns: { id: $id }
          _set: {
            acceptance_state: scheduled
            acceptance_activates_at: $activates
            acceptance_deadline_at: null
            grace_deadline_at: null
            estimated_prep_minutes: $prep
            busy_extra_prep_minutes: 0
            updated_at: "now()"
          }
        ) { id }
      }`,
      { id: order.id, activates: activationAt.toISOString(), prep }
    );
    const waitSeconds = Math.max(
      1,
      Math.round((activationAt.getTime() - Date.now()) / 1000)
    );
    await this.waitAndExecute.scheduleAcceptanceTimeout(
      'order.acceptance_activate',
      { order_id: order.id },
      waitSeconds
    );
    this.logger.log(
      `Scheduled acceptance for ${order.order_number} at ${activationAt.toISOString()}`
    );
  }

  private async computeActivationAt(
    order: SlaOrder,
    prepMinutes: number,
    timing: { activationLeadMinutes: number }
  ): Promise<Date | null> {
    const window = order.delivery_time_windows?.[0];
    if (!window?.preferred_date || !window.time_slot_start) return null;
    const timezone = await this.resolveOrderTimezone(order);
    const [h, m] = window.time_slot_start.split(':').map(Number);
    const readiness = this.createDateTimeInTimezone(
      window.preferred_date,
      h,
      m || 0,
      timezone
    );
    const prepMs = prepMinutes * 60 * 1000;
    const leadMs = timing.activationLeadMinutes * 60 * 1000;
    return new Date(readiness.getTime() - prepMs - leadMs);
  }

  private async resolveOrderTimezone(order: SlaOrder): Promise<string> {
    const clientTz = order.client?.user?.timezone;
    if (clientTz && isValidIanaTimezone(clientTz)) return clientTz;
    const country =
      order.business_location?.address?.country ||
      order.delivery_address?.country ||
      'GA';
    const configTz = await this.deliveryConfigService.getTimezone(country);
    if (configTz && isValidIanaTimezone(configTz)) return configTz;
    const fromCountry = timezoneFromAddressCountryCode(country);
    if (isValidIanaTimezone(fromCountry)) return fromCountry;
    return DEFAULT_USER_TIMEZONE;
  }

  private createDateTimeInTimezone(
    preferredDate: string,
    hours: number,
    minutes: number,
    timezone: string
  ): Date {
    const { year, month, day } =
      parseCalendarDatePartsFromPreferredDate(preferredDate);
    const dt = DateTime.fromObject(
      { year, month, day, hour: hours, minute: minutes, second: 0 },
      { zone: timezone }
    );
    if (!dt.isValid) {
      throw new Error(`Invalid datetime: ${dt.invalidReason}`);
    }
    return dt.toUTC().toJSDate();
  }

  private async notifyAcceptanceActivate(
    order: SlaOrder,
    timeoutSec: number
  ): Promise<void> {
    try {
      await this.notifications.sendOrderAcceptanceActivatePush({
        businessUserId: order.business?.user_id,
        orderId: order.id,
        orderNumber: order.order_number,
        preferredLanguage: order.business?.user?.preferred_language,
        acceptanceTimeoutSeconds: timeoutSec,
        clientName: `${order.client?.user?.first_name || ''} ${
          order.client?.user?.last_name || ''
        }`.trim(),
        businessLocationId: order.business_location_id,
      });
    } catch (error: any) {
      this.logger.error(`Activate notify failed: ${error?.message}`);
    }
  }

  private async fetchOrderForSla(orderId: string): Promise<SlaOrder | null> {
    const res = await this.hasura.executeQuery(
      `query OrderSla($id: uuid!) {
        orders_by_pk(id: $id) {
          id order_number current_status acceptance_state business_id
          business_location_id acceptance_deadline_at grace_deadline_at
          estimated_prep_minutes acceptance_activates_at
          busy_extra_prep_minutes updated_at
          client {
            user_id
            user {
              first_name last_name email phone_number
              preferred_language timezone
            }
          }
          business {
            user_id name
            user { preferred_language email }
          }
          business_location { address { country } }
          delivery_address { country }
          delivery_time_windows(
            order_by: { created_at: desc }
            limit: 1
          ) {
            preferred_date
            time_slot_start
            time_slot_end
            is_confirmed
          }
        }
      }`,
      { id: orderId }
    );
    return res.orders_by_pk;
  }

  private async fetchPendingAcceptanceDetail(
    orderId: string
  ): Promise<
    (PendingAcceptanceOrder & { business_location_id?: string | null }) | null
  > {
    const res = await this.hasura.executeQuery(
      `query OrderAcceptDetail($id: uuid!) {
        orders_by_pk(id: $id) {
          id order_number current_status acceptance_state
          acceptance_deadline_at grace_deadline_at
          busy_extra_prep_minutes estimated_prep_minutes
          created_at total_amount currency fulfillment_method
          fulfillment_timing promised_ready_at promised_fulfill_by
          business_id business_location_id
          client { user { first_name last_name } }
          order_items { item_name quantity }
        }
      }`,
      { id: orderId }
    );
    return res.orders_by_pk;
  }

  private async assertBusinessOwnsOrder(
    businessId: string,
    userId: string
  ): Promise<void> {
    const res = await this.hasura.executeQuery(
      `query Own($id: uuid!) {
        businesses_by_pk(id: $id) { user_id }
      }`,
      { id: businessId }
    );
    if (res.businesses_by_pk?.user_id !== userId) {
      throw new HttpException('Unauthorized', HttpStatus.FORBIDDEN);
    }
  }

  private async notifyEscalation(order: {
    id: string;
    order_number: string;
    business_location_id?: string | null;
    business?: {
      user_id?: string;
      name?: string;
      user?: { preferred_language?: string | null } | null;
    } | null;
  }): Promise<void> {
    try {
      await this.notifications.sendOrderAcceptanceEscalation({
        businessUserId: order.business?.user_id,
        orderId: order.id,
        orderNumber: order.order_number,
        preferredLanguage: order.business?.user?.preferred_language,
        graceSeconds: this.orderConfig().acceptanceGraceSeconds,
        businessLocationId: order.business_location_id,
      });
      this.logger.warn(
        `Order ${order.order_number} escalated: merchant no response (admin alert via reliability dashboard)`
      );
    } catch (error: any) {
      this.logger.error(`Escalation notify failed: ${error?.message}`);
    }
  }

  private async notifyClientBusy(
    order: PendingAcceptanceOrder,
    estimatedPrepMinutes: number
  ): Promise<void> {
    try {
      const detail = await this.fetchOrderForSla(order.id);
      await this.notifications.sendOrderBusyPush({
        clientUserId: detail?.client?.user_id,
        orderId: order.id,
        orderNumber: order.order_number,
        estimatedPrepMinutes,
        preferredLanguage: detail?.client?.user?.preferred_language,
      });
    } catch (error: any) {
      this.logger.error(`Busy notify failed: ${error?.message}`);
    }
  }

  private async bumpAcceptedCounters(
    businessId: string,
    latencyMs: number
  ): Promise<void> {
    await this.hasura.executeMutation(
      `mutation BumpAccepted($id: uuid!, $ms: bigint!) {
        update_businesses_by_pk(
          pk_columns: { id: $id }
          _inc: { orders_accepted_count: 1, acceptance_latency_sum_ms: $ms }
          _set: { updated_at: "now()" }
        ) { id }
      }`,
      { id: businessId, ms: latencyMs }
    );
    await this.recomputeReliability(businessId);
  }

  private async recordAutoDecline(
    businessId: string,
    orderId: string
  ): Promise<void> {
    await this.hasura.executeMutation(
      `mutation BumpAutoDecline($id: uuid!) {
        update_businesses_by_pk(
          pk_columns: { id: $id }
          _inc: { orders_auto_declined_count: 1 }
          _set: { updated_at: "now()" }
        ) { id }
      }`,
      { id: businessId }
    );
    const reliability = await this.recomputeReliability(businessId);
    if (reliability.auto_decline_rolling_30d === 1) {
      await this.sendFirstMissReminder(businessId, orderId);
    }
    if (reliability.tier === 'suspend') {
      await this.suspendBusinessForReliability(businessId);
    }
  }

  /** Live 30-day auto-decline count from orders (decays as old rows age out). */
  private async refreshRollingAutoDeclines(businessId: string): Promise<number> {
    const since = new Date(
      Date.now() - 30 * 24 * 60 * 60 * 1000
    ).toISOString();
    const res = await this.hasura.executeQuery(
      `query RollingAutoDeclines($bid: uuid!, $since: timestamptz!) {
        orders_aggregate(
          where: {
            business_id: { _eq: $bid }
            cancelled_by: { _eq: "system" }
            cancellation_reason_id: { _eq: 19 }
            cancelled_at: { _gte: $since }
          }
        ) { aggregate { count } }
      }`,
      { bid: businessId, since }
    );
    const count = res.orders_aggregate?.aggregate?.count ?? 0;
    await this.hasura.executeMutation(
      `mutation SetRolling($id: uuid!, $n: Int!) {
        update_businesses_by_pk(
          pk_columns: { id: $id }
          _set: { auto_decline_rolling_30d: $n, updated_at: "now()" }
        ) { id }
      }`,
      { id: businessId, n: count }
    );
    return count;
  }

  private async suspendBusinessForReliability(businessId: string): Promise<void> {
    try {
      await this.merchantLifecycleService.suspendBySystem(businessId);
      this.logger.warn(`Suspended business ${businessId} for acceptance misses`);
    } catch (error: any) {
      this.logger.error(`Suspend after auto-declines failed: ${error?.message}`);
    }
  }

  private async sendFirstMissReminder(
    businessId: string,
    orderId: string
  ): Promise<void> {
    const biz = await this.hasura.executeQuery(
      `query BizUser($id: uuid!) {
        businesses_by_pk(id: $id) {
          user_id name
          user { preferred_language email }
        }
      }`,
      { id: businessId }
    );
    const order = await this.hasura.executeQuery(
      `query OrdNum($id: uuid!) {
        orders_by_pk(id: $id) { order_number }
      }`,
      { id: orderId }
    );
    const b = biz.businesses_by_pk;
    if (!b?.user_id) return;
    await this.notifications.sendMerchantMissedOrderReminder({
      businessUserId: b.user_id,
      orderId,
      orderNumber: order.orders_by_pk?.order_number || '',
      preferredLanguage: b.user?.preferred_language,
    });
  }

  private async recomputeReliability(businessId: string): Promise<{
    tier: ReliabilityTier;
    auto_decline_rolling_30d: number;
  }> {
    const rolling = await this.refreshRollingAutoDeclines(businessId);
    const res = await this.hasura.executeQuery(
      `query RelInputs($id: uuid!) {
        businesses_by_pk(id: $id) {
          orders_accepted_count
          orders_auto_declined_count
          orders_merchant_cancelled_count
          auto_decline_rolling_30d
        }
      }`,
      { id: businessId }
    );
    const b = res.businesses_by_pk;
    const accepted = b?.orders_accepted_count || 0;
    const auto = b?.orders_auto_declined_count || 0;
    const cancelled = b?.orders_merchant_cancelled_count || 0;
    const denom = Math.max(1, accepted + auto + cancelled);
    const acceptRate = accepted / denom;
    const autoRate = auto / denom;
    const score = Math.max(
      0,
      Math.min(100, Math.round(acceptRate * 100 - autoRate * 40 - (cancelled / denom) * 20))
    );
    const tier = this.resolveTier(rolling, autoRate, denom);
    await this.hasura.executeMutation(
      `mutation SetRel($id: uuid!, $score: numeric!, $tier: String!) {
        update_businesses_by_pk(
          pk_columns: { id: $id }
          _set: { reliability_score: $score, reliability_tier: $tier, updated_at: "now()" }
        ) { id }
      }`,
      { id: businessId, score, tier }
    );
    return { tier, auto_decline_rolling_30d: rolling };
  }

  private resolveTier(
    rolling: number,
    autoRate: number,
    denom: number
  ): ReliabilityTier {
    const cfg = this.orderConfig();
    if (
      rolling >= cfg.reliabilitySuspendAutoDeclines ||
      (denom >= 10 && autoRate >= 0.35)
    ) {
      return 'suspend';
    }
    if (
      rolling >= cfg.reliabilityRestrictAutoDeclines ||
      (denom >= 10 && autoRate >= 0.2)
    ) {
      return 'restrict';
    }
    if (
      rolling >= cfg.reliabilityDemoteAutoDeclines ||
      (denom >= 10 && autoRate >= 0.1)
    ) {
      return 'demote';
    }
    if (rolling >= 1) return 'warn';
    return 'ok';
  }
}

import {
  CASH_AT_PICKUP_PAYMENT_METHOD,
  DEFAULT_CASH_PICKUP_STALE_EXPIRE_HOURS,
} from './cash-at-pickup.util';
import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Configuration } from '../config/configuration';
import { DeliveryConfigService } from '../delivery-configs/delivery-configs.service';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { PurchaseCreditsService } from '../payment-programs/purchase-credits.service';
import { NotificationsService } from '../notifications/notifications.service';
import { StripeCaptureService } from '../stripe-payments/stripe-capture.service';
import { StripeRefundService } from '../stripe-payments/stripe-refund.service';
import {
  isOrderWindowStale,
  resolveCleanupTimezone,
  type CleanupWindowOrder,
} from './order-cleanup-window.util';
import {
  CANCEL_REASON_NOT_PICKED_UP_IN_TIME,
  CANCEL_REASON_PAYMENT_NOT_COMPLETED,
  PAYMENT_FAILED_GRACE_MINUTES,
  PRE_PICKUP_AGENT_STATUSES,
} from './order-cleanup.constants';
import { OrderQueueService } from './order-queue.service';
import { releaseReservedInventory } from './release-reserved-inventory.util';
import { reportMoneyAnomaly } from '../common/utils/money-alert.util';
import { isCashDeliveryMerchantCashPaid } from './cash-at-delivery.util';

const PICKUP_FLIGHT_QUERY = `
  query AgentPickupInFlight($orderId: uuid!, $orderNumber: String!) {
    orders_by_pk(id: $orderId) {
      payment_source
      payment_captured_at
      payment_method
      merchant_cash_paid_at
      order_holds(limit: 1) { item_settlement_completed_at item_settlement_claimed_at }
    }
    stripe_payment_transactions(
      where: {
        entity_id: { _eq: $orderNumber }
        payment_entity: { _eq: "order" }
        status: { _in: ["success", "authorized", "capture_pending"] }
      }
      order_by: { created_at: desc }
      limit: 1
    ) { capture_method }
  }
`;

interface PickupFlightRow {
  payment_source?: string | null;
  payment_captured_at?: string | null;
  payment_method?: string | null;
  merchant_cash_paid_at?: string | null;
  capture_method?: string | null;
  order_holds?: Array<{
    item_settlement_completed_at?: string | null;
    item_settlement_claimed_at?: string | null;
  }>;
}

interface CleanupOrderRow extends CleanupWindowOrder {
  id: string;
  order_number: string;
  current_status: string;
  fulfillment_method?: string | null;
  payment_status?: string | null;
  payment_source?: string | null;
  created_at?: string;
  updated_at?: string;
  client?: {
    user_id?: string;
    user?: {
      timezone?: string | null;
      preferred_language?: string | null;
    } | null;
  } | null;
  business?: {
    user_id?: string;
    user?: { preferred_language?: string | null } | null;
  } | null;
  assigned_agent_id?: string | null;
  order_items?: Array<{
    id: string;
    business_inventory_id?: string | null;
    quantity?: number;
    variant_snapshot?: { quantity?: number | string | null } | null;
  }>;
  order_status_history?: Array<{ status?: string | null; created_at?: string }>;
}

interface DigestParty {
  userId: string;
  preferredLanguage?: string | null;
  persona: 'client' | 'business';
  orderNumbers: string[];
}

/**
 * Daily stale-order cleanup (singleton; safe for cron).
 * Must not inject request-scoped providers.
 */
@Injectable()
export class OrderCleanupService {
  private readonly logger = new Logger(OrderCleanupService.name);

  constructor(
    private readonly hasuraSystemService: HasuraSystemService,
    private readonly stripeCaptureService: StripeCaptureService,
    private readonly stripeRefundService: StripeRefundService,
    private readonly orderQueueService: OrderQueueService,
    private readonly notificationsService: NotificationsService,
    private readonly deliveryConfigService: DeliveryConfigService,
    private readonly configService: ConfigService<Configuration>,
    @Optional() private readonly purchaseCredits?: PurchaseCreditsService
  ) {}

  async runDailyCleanup(): Promise<{
    skipped?: boolean;
    pendingPaymentCancelled: number;
    readyForPickupCancelled: number;
    agentPickupCancelled: number;
  }> {
    const cfg = this.configService.get<Configuration['order']>('order');
    if (cfg?.cleanupEnabled === false) {
      this.logger.debug('Order cleanup disabled; skipping');
      return {
        skipped: true,
        pendingPaymentCancelled: 0,
        readyForPickupCancelled: 0,
        agentPickupCancelled: 0,
      };
    }
    const grace = cfg?.cleanupGraceHours ?? 24;
    const limit = cfg?.cleanupBatchLimit ?? 100;
    const storePickupDays = cfg?.storePickupCancelDays ?? 7;
    const pending = await this.cancelStalePendingPaymentOrders(grace, limit);
    const storePickup = await this.cancelStaleStorePickupOrders(
      storePickupDays,
      limit
    );
    const cashPickup = await this.cancelStaleCashPickupOrders(
      DEFAULT_CASH_PICKUP_STALE_EXPIRE_HOURS,
      limit
    );
    const missed = await this.cancelMissedPickupOrders(grace, limit);
    const agentPickup = await this.cancelMissedAgentPickupOrders(grace, limit);
    const readyCancelled = storePickup + cashPickup + missed;
    // In-delivery orders (item with the agent) are never auto-failed here; the
    // hourly OrderDeliveryOverdueService marks, reminds and escalates them.
    this.logger.log(
      `Order cleanup: pending_payment=${pending}, store_pickup=${storePickup}, ready_window=${missed}, agent_pickup_cancelled=${agentPickup}`
    );
    return {
      pendingPaymentCancelled: pending,
      readyForPickupCancelled: readyCancelled,
      agentPickupCancelled: agentPickup,
    };
  }

  /**
   * Cancel pending_payment untouched longer than grace; one digest per party.
   * Uses updated_at so payment retries reset the clock.
   */
  async cancelStalePendingPaymentOrders(
    graceHours: number,
    limit: number
  ): Promise<number> {
    const cutoff = new Date(
      Date.now() - graceHours * 60 * 60 * 1000
    ).toISOString();
    const orders = await this.queryPendingPaymentOrders(cutoff, limit);
    const digests = new Map<string, DigestParty>();
    let count = 0;
    for (const order of orders) {
      const ok = await this.cancelPendingPaymentOrder(order);
      if (!ok) continue;
      count += 1;
      this.collectDigest(digests, order);
    }
    await this.sendDigests([...digests.values()]);
    return count;
  }

  /**
   * Cancel store-pickup ready_for_pickup orders that entered ready ≥ cancelDays ago.
   * Delivery/shipping keep window+grace via cancelMissedPickupOrders.
   */
  async cancelStaleStorePickupOrders(
    cancelDays: number,
    limit: number
  ): Promise<number> {
    const pageSize = Math.max(limit, 50);
    let count = 0;
    let offset = 0;
    for (let page = 0; page < 20 && count < limit; page += 1) {
      const orders = await this.queryStorePickupReadyOrders(pageSize, offset);
      if (!orders.length) break;
      for (const order of orders) {
        if (count >= limit) break;
        if (!this.isStorePickupStale(order, cancelDays)) continue;
        if (await this.cancelStaleStorePickupOrder(order)) count += 1;
      }
      offset += orders.length;
      if (orders.length < pageSize) break;
    }
    return count;
  }

  /** Cancel non-pickup ready_for_pickup when pickup/delivery window + grace has passed. */
  async cancelMissedPickupOrders(
    graceHours: number,
    limit: number
  ): Promise<number> {
    return this.processWindowOrders(
      ['ready_for_pickup'],
      graceHours,
      limit,
      async (order) => {
        if ((order.fulfillment_method || '').toLowerCase() === 'pickup') {
          return false;
        }
        if (!(await this.isStaleWindowOrder(order, graceHours))) return false;
        return this.cancelMissedPickupOrder(order);
      }
    );
  }

  /**
   * CAS-cancel a single unpaid pending_payment order (Lambda timeout / payment-failed grace).
   * Shared by wait-handler and createOrder compensation.
   */
  async cancelUnpaidPendingPaymentAsSystem(
    orderId: string,
    notes: string,
    options?: {
      reason?: 'timeout' | 'payment_failed_grace';
      allowPendingUnpaid?: boolean;
      /** Cooked-food MoMo: cancel after confirm if still unpaid. */
      allowConfirmedUnpaid?: boolean;
      /** Cash at Pickup: auto-expire uncollected ready_for_pickup orders after 24h. */
      allowReadyForPickupUnpaid?: boolean;
      /** Pay-after-agent-assigned: auto-cancel unpaid assigned_to_agent orders after payment window. */
      allowAssignedUnpaid?: boolean;
      notifyViaStatusUpdated?: boolean;
      releaseInventory?: boolean;
    }
  ): Promise<{ cancelled: boolean; skipped?: boolean; reason?: string }> {
    const order = await this.fetchOrderForUnpaidCancel(orderId);
    if (!order) {
      return { cancelled: false, skipped: true, reason: 'not_found' };
    }
    const skipReason = this.unpaidCancelSkipReason(order, options);
    if (skipReason) {
      return { cancelled: false, skipped: true, reason: skipReason };
    }
    const ok = await this.cancelUnpaidOrder(
      order,
      order.current_status,
      notes,
      notes,
      options?.releaseInventory !== false,
      options?.notifyViaStatusUpdated === true
    );
    return ok
      ? { cancelled: true }
      : { cancelled: false, skipped: true, reason: 'claim_lost' };
  }

  private unpaidCancelSkipReason(
    order: CleanupOrderRow,
    options?: {
      reason?: 'timeout' | 'payment_failed_grace';
      allowPendingUnpaid?: boolean;
      allowConfirmedUnpaid?: boolean;
      allowReadyForPickupUnpaid?: boolean;
      allowAssignedUnpaid?: boolean;
    }
  ): string | null {
    const status = order.current_status;
    const allowed =
      status === 'pending_payment' ||
      (options?.allowPendingUnpaid === true && status === 'pending') ||
      (options?.allowConfirmedUnpaid === true && status === 'confirmed') ||
      (options?.allowReadyForPickupUnpaid === true &&
        status === 'ready_for_pickup') ||
      (options?.allowAssignedUnpaid === true &&
        status === 'assigned_to_agent');
    if (!allowed) {
      return `status_${status}`;
    }
    if ((order.payment_status || '').toLowerCase() === 'paid') {
      return 'already_paid';
    }
    if (options?.reason === 'payment_failed_grace') {
      return this.shouldSkipPaymentFailedGraceCancel(order);
    }
    return null;
  }

  private shouldSkipPaymentFailedGraceCancel(
    order: CleanupOrderRow & { payment_failed_at?: string | null }
  ): string | null {
    if ((order.payment_status || '').toLowerCase() !== 'failed') {
      return 'payment_not_failed';
    }
    const failedAtRaw = order.payment_failed_at;
    if (!failedAtRaw) {
      return 'missing_payment_failed_at';
    }
    const failedAt = new Date(failedAtRaw).getTime();
    if (Number.isNaN(failedAt)) {
      return 'invalid_payment_failed_at';
    }
    const elapsedMs = Date.now() - failedAt;
    if (elapsedMs < PAYMENT_FAILED_GRACE_MINUTES * 60 * 1000) {
      return 'grace_not_elapsed';
    }
    return null;
  }

  private async fetchOrderForUnpaidCancel(
    orderId: string
  ): Promise<
    (CleanupOrderRow & { payment_failed_at?: string | null }) | null
  > {
    const res = await this.hasuraSystemService.executeQuery<{
      orders_by_pk: (CleanupOrderRow & { payment_failed_at?: string | null }) | null;
    }>(
      `
      query OrderForUnpaidCancel($orderId: uuid!) {
        orders_by_pk(id: $orderId) {
          id
          order_number
          current_status
          payment_status
          payment_source
          payment_failed_at
          order_items { id business_inventory_id quantity variant_snapshot }
        }
      }
    `,
      { orderId }
    );
    return res.orders_by_pk;
  }

  /**
   * Assigned to an agent but never picked up, past window + grace: cancel through
   * the same claim path as a missed ready_for_pickup (CAS on assigned_to_agent,
   * Stripe auth cancel or refund, inventory release, order.cancelled to the Lambda,
   * which releases the client / delivery / agent holds). Not the failed-delivery path.
   */
  async cancelMissedAgentPickupOrders(
    graceHours: number,
    limit: number
  ): Promise<number> {
    return this.processWindowOrders(
      [...PRE_PICKUP_AGENT_STATUSES],
      graceHours,
      limit,
      async (order) => {
        if (!(await this.isStaleWindowOrder(order, graceHours))) return false;
        if (await this.agentPickupInFlight(order)) return false;
        return this.cancelMissedAgentPickupOrder(order);
      }
    );
  }

  /** Paginate window candidates so non-stale rows cannot starve the batch. */
  private async processWindowOrders(
    statuses: string[],
    graceHours: number,
    limit: number,
    handle: (order: CleanupOrderRow) => Promise<boolean>
  ): Promise<number> {
    const pageSize = Math.max(limit, 50);
    let count = 0;
    let offset = 0;
    for (let page = 0; page < 20 && count < limit; page += 1) {
      const orders = await this.queryWindowOrders(
        statuses,
        graceHours,
        pageSize,
        offset
      );
      if (!orders.length) break;
      for (const order of orders) {
        if (count >= limit) break;
        if (await handle(order)) count += 1;
      }
      offset += orders.length;
      if (orders.length < pageSize) break;
    }
    return count;
  }

  private async cancelPendingPaymentOrder(
    order: CleanupOrderRow
  ): Promise<boolean> {
    return this.cancelUnpaidOrder(
      order,
      'pending_payment',
      'Payment not completed in time',
      'Auto-cancelled: payment not completed in time'
    );
  }

  private async cancelUnpaidOrder(
    order: CleanupOrderRow,
    expectedStatus: string,
    notes: string,
    historyNotes: string,
    releaseInventory = true,
    notifyViaStatusUpdated = false
  ): Promise<boolean> {
    const ok = await this.cancelWithClaim(
      order,
      expectedStatus,
      CANCEL_REASON_PAYMENT_NOT_COMPLETED,
      notes,
      historyNotes,
      notifyViaStatusUpdated,
      releaseInventory,
      // Unpaid auto-cancel must never win against a payment that landed after our
      // pre-read (pay-after goods stay `confirmed` once paid, so status alone is not enough).
      true
    );
    if (ok) await this.restorePurchaseCredits(order.id);
    return ok;
  }

  private async restorePurchaseCredits(orderId: string): Promise<void> {
    try {
      await this.purchaseCredits?.restore(orderId);
    } catch (error: any) {
      this.logger.warn(
        `Purchase credit restore failed for ${orderId}: ${error?.message}`
      );
    }
  }

  private async cancelMissedPickupOrder(
    order: CleanupOrderRow
  ): Promise<boolean> {
    return this.cancelAndRestoreCredits(
      order,
      'ready_for_pickup',
      CANCEL_REASON_NOT_PICKED_UP_IN_TIME,
      'Order was not picked up in time',
      'Auto-cancelled: not picked up before window elapsed',
      true
    );
  }

  private async cancelStaleStorePickupOrder(
    order: CleanupOrderRow
  ): Promise<boolean> {
    return this.cancelAndRestoreCredits(
      order,
      'ready_for_pickup',
      CANCEL_REASON_NOT_PICKED_UP_IN_TIME,
      'Order was not picked up in time',
      'Auto-cancelled: store pickup not collected within 7 days',
      true
    );
  }

  private async cancelAndRestoreCredits(
    order: CleanupOrderRow,
    expectedStatus: string,
    reasonId: number,
    notes: string,
    historyNotes: string,
    notifyViaStatusUpdated: boolean
  ): Promise<boolean> {
    const ok = await this.cancelWithClaim(
      order,
      expectedStatus,
      reasonId,
      notes,
      historyNotes,
      notifyViaStatusUpdated
    );
    if (ok) await this.restorePurchaseCredits(order.id);
    return ok;
  }

  private isStorePickupStale(
    order: CleanupOrderRow,
    cancelDays: number,
    now: Date = new Date()
  ): boolean {
    const readyAt = this.resolveReadyForPickupAt(order);
    if (!readyAt) return false;
    const staleAt = readyAt.getTime() + cancelDays * 24 * 60 * 60 * 1000;
    return staleAt <= now.getTime();
  }

  private resolveReadyForPickupAt(order: CleanupOrderRow): Date | null {
    const history = order.order_status_history ?? [];
    const readyRows = history
      .filter((row) => row.status === 'ready_for_pickup' && row.created_at)
      .map((row) => new Date(row.created_at as string))
      .filter((d) => !Number.isNaN(d.getTime()))
      .sort((a, b) => a.getTime() - b.getTime());
    if (readyRows[0]) return readyRows[0];
    if (order.updated_at) {
      const updated = new Date(order.updated_at);
      if (!Number.isNaN(updated.getTime())) return updated;
    }
    return null;
  }

  /** CAS-claim cancel before Stripe so payment/agent races cannot overwrite. */
  private async cancelWithClaim(
    order: CleanupOrderRow,
    expectedStatus: string,
    reasonId: number,
    notes: string,
    historyNotes: string,
    notifyViaStatusUpdated: boolean,
    releaseInventory = true,
    requireUnpaid = false
  ): Promise<boolean> {
    const claimed = await this.claimCancelled(
      order.id,
      expectedStatus,
      reasonId,
      notes,
      requireUnpaid
    );
    if (!claimed) return false;
    try {
      return await this.finalizeClaimedCancel(
        order,
        expectedStatus,
        historyNotes,
        notifyViaStatusUpdated,
        releaseInventory
      );
    } catch (error) {
      if (!(error as { paymentFinalized?: boolean }).paymentFinalized) {
        await this.revertCancelledClaim(order.id, expectedStatus);
      }
      throw error;
    }
  }

  private async revertCancelledClaim(
    orderId: string,
    previousStatus: string
  ): Promise<void> {
    await this.hasuraSystemService.executeMutation(
      `mutation RevertCancelledClaim($orderId: uuid!, $previousStatus: order_status!) {
        update_orders(
          where: {
            id: { _eq: $orderId }
            current_status: { _eq: cancelled }
          }
          _set: {
            current_status: $previousStatus
            cancelled_by: null
            cancelled_at: null
            cancellation_reason_id: null
            cancellation_notes: null
            updated_at: "now()"
          }
        ) { affected_rows }
      }`,
      { orderId, previousStatus }
    );
  }

  private async finalizeClaimedCancel(
    order: CleanupOrderRow,
    previousStatus: string,
    historyNotes: string,
    notifyViaStatusUpdated: boolean,
    releaseInventory = true
  ): Promise<boolean> {
    const payment = await this.getOrderPaymentFields(order.id);
    let paymentFinalized = false;
    let paymentStatus: 'cancelled' | 'refunded' | 'paid' | null = null;
    try {
      paymentStatus = await this.releaseOrRefundStripe({
        ...order,
        ...payment,
      });
      paymentFinalized = true;
      await this.patchPaymentStatus(order.id, paymentStatus);
      await this.insertSystemHistory(order.id, 'cancelled', historyNotes);
      await this.runCancelSideEffects(
        order,
        previousStatus,
        historyNotes,
        notifyViaStatusUpdated,
        releaseInventory
      );
    } catch (error) {
      if (paymentFinalized) {
        this.logger.error(
          `Post-payment cancel finalization failed for ${order.id}: ${
            error instanceof Error ? error.message : String(error)
          }`
        );
        if (paymentStatus) {
          await this.patchPaymentStatus(order.id, paymentStatus).catch(
            (patchError: any) =>
              this.logger.error(
                `Payment status sync retry failed for ${order.id}: ${patchError?.message}`
              )
          );
        }
        await this.insertSystemHistory(order.id, 'cancelled', historyNotes).catch(
          (historyError: any) =>
            this.logger.error(
              `Cancellation history retry failed for ${order.id}: ${historyError?.message}`
            )
        );
        await this.runCancelSideEffects(
          order,
          previousStatus,
          historyNotes,
          notifyViaStatusUpdated,
          releaseInventory
        ).catch((sideEffectError: any) =>
          this.logger.error(
            `Cancellation side-effect retry failed for ${order.id}: ${sideEffectError?.message}`
          )
        );
        return false;
      }
      (error as { paymentFinalized?: boolean }).paymentFinalized =
        paymentFinalized;
      throw error;
    }
    return true;
  }

  private async cancelMissedAgentPickupOrder(
    order: CleanupOrderRow
  ): Promise<boolean> {
    const claimed = await this.claimCancelled(
      order.id,
      'assigned_to_agent',
      CANCEL_REASON_NOT_PICKED_UP_IN_TIME,
      'Order was not picked up in time'
    );
    if (!claimed) return false;
    // A pickup racing this claim may have captured the card or started the item
    // settlement just before it: give the order back rather than refund a sale the
    // merchant is being paid for (the agent's pickup then completes normally).
    if (await this.agentPickupInFlight(order)) {
      await this.revertCancelledClaim(order.id, 'assigned_to_agent');
      reportMoneyAnomaly(
        this.logger,
        'agent_pickup_cancel_race',
        `order=${order.order_number} orderId=${order.id}: pickup capture/settlement started during auto-cancel; cancel reverted`,
        { orderId: order.id }
      );
      return false;
    }
    try {
      const ok = await this.finalizeClaimedCancel(
        order,
        'assigned_to_agent',
        'Auto-cancelled: agent did not pick up before the window elapsed',
        true,
        true
      );
      if (ok) await this.restorePurchaseCredits(order.id);
      return ok;
    } catch (error) {
      if (!(error as { paymentFinalized?: boolean }).paymentFinalized) {
        await this.revertCancelledClaim(order.id, 'assigned_to_agent');
      }
      throw error;
    }
  }

  /**
   * True when pickup has already moved money. Item settlement is the signal for
   * every rail. A captured card counts only when capture_method is manual:
   * that capture runs inside pickup, while status is still assigned_to_agent.
   * Automatic capture is taken at checkout, so its timestamp must not block
   * a later missed-pickup refund.
   */
  private async agentPickupInFlight(order: CleanupOrderRow): Promise<boolean> {
    const row = await this.loadPickupFlight(order);
    if (!row) return true;
    if (this.itemSettlementStarted(row)) return true;
    if (isCashDeliveryMerchantCashPaid(row)) return true;
    return this.manualCaptureDuringPickup(row);
  }

  private async loadPickupFlight(
    order: CleanupOrderRow
  ): Promise<PickupFlightRow | null> {
    const res = await this.hasuraSystemService.executeQuery<{
      orders_by_pk: Omit<PickupFlightRow, 'capture_method'> | null;
      stripe_payment_transactions: Array<{ capture_method?: string | null }>;
    }>(PICKUP_FLIGHT_QUERY, {
      orderId: order.id,
      orderNumber: order.order_number,
    });
    const row = res.orders_by_pk;
    if (!row) return null;
    return {
      ...row,
      capture_method: res.stripe_payment_transactions?.[0]?.capture_method ?? null,
    };
  }

  private itemSettlementStarted(row: PickupFlightRow): boolean {
    const hold = row.order_holds?.[0];
    return !!(
      hold?.item_settlement_completed_at || hold?.item_settlement_claimed_at
    );
  }

  /**
   * Manual capture while still assigned means pickup is between capture and status change.
   * Only a confirmed automatic (checkout) capture lets the cancel proceed; when no live
   * Stripe transaction is found the capture method is unknown, so stay fail-closed.
   */
  private manualCaptureDuringPickup(row: PickupFlightRow): boolean {
    if (row.payment_source !== 'credit_card' || !row.payment_captured_at) return false;
    return row.capture_method !== 'automatic';
  }

  private async isStaleWindowOrder(
    order: CleanupOrderRow,
    graceHours: number
  ): Promise<boolean> {
    const country =
      order.business_location?.address?.country ||
      order.delivery_address?.country ||
      'GA';
    const configTz = await this.deliveryConfigService.getTimezone(country);
    const tz = resolveCleanupTimezone(order, configTz);
    return isOrderWindowStale(order, graceHours, tz);
  }

  private collectDigest(
    digests: Map<string, DigestParty>,
    order: CleanupOrderRow
  ): void {
    const clientId = order.client?.user_id?.trim();
    if (clientId) {
      this.addDigest(
        digests,
        `client:${clientId}`,
        clientId,
        order.client?.user?.preferred_language,
        'client',
        order.order_number
      );
    }
    const businessId = order.business?.user_id?.trim();
    if (businessId) {
      this.addDigest(
        digests,
        `business:${businessId}`,
        businessId,
        order.business?.user?.preferred_language,
        'business',
        order.order_number
      );
    }
  }

  private addDigest(
    digests: Map<string, DigestParty>,
    key: string,
    userId: string,
    preferredLanguage: string | null | undefined,
    persona: 'client' | 'business',
    orderNumber: string
  ): void {
    const existing = digests.get(key);
    if (existing) {
      existing.orderNumbers.push(orderNumber);
      return;
    }
    digests.set(key, {
      userId,
      preferredLanguage,
      persona,
      orderNumbers: [orderNumber],
    });
  }

  private async sendDigests(parties: DigestParty[]): Promise<void> {
    for (const party of parties) {
      await this.notificationsService.sendPendingPaymentCleanupDigestPush({
        userId: party.userId,
        orderNumbers: party.orderNumbers,
        preferredLanguage: party.preferredLanguage,
        persona: party.persona,
      });
    }
  }

  private async queryPendingPaymentOrders(
    cutoff: string,
    limit: number
  ): Promise<CleanupOrderRow[]> {
    const paymentFailedCutoff = new Date(
      Date.now() - PAYMENT_FAILED_GRACE_MINUTES * 60 * 1000
    ).toISOString();
    const res = await this.hasuraSystemService.executeQuery<{
      orders: CleanupOrderRow[];
    }>(
      `
      query StalePendingPaymentOrders(
        $cutoff: timestamptz!
        $paymentFailedCutoff: timestamptz!
        $limit: Int!
      ) {
        orders(
          where: {
            current_status: { _eq: "pending_payment" }
            updated_at: { _lt: $cutoff }
            _or: [
              { payment_failed_at: { _is_null: true } }
              { payment_failed_at: { _lt: $paymentFailedCutoff } }
            ]
          }
          order_by: { updated_at: asc }
          limit: $limit
        ) {
          id
          order_number
          current_status
          payment_status
          payment_source
          created_at
          updated_at
          client { user_id user { preferred_language timezone } }
          business { user_id user { preferred_language } }
          order_items { id business_inventory_id quantity variant_snapshot }
        }
      }
    `,
      { cutoff, paymentFailedCutoff, limit }
    );
    return res.orders ?? [];
  }

  private async queryWindowOrders(
    statuses: string[],
    graceHours: number,
    limit: number,
    offset = 0
  ): Promise<CleanupOrderRow[]> {
    // Coarse filter: any past calendar date or pickup_by past grace; precise check in Node.
    // Store pickup is cancelled by cancelStaleStorePickupOrders (7-day status clock).
    const todayUtc = new Date().toISOString().slice(0, 10);
    const pickupCutoff = new Date(
      Date.now() - graceHours * 60 * 60 * 1000
    ).toISOString();
    const res = await this.hasuraSystemService.executeQuery<{
      orders: CleanupOrderRow[];
    }>(
      `
      query StaleWindowOrders(
        $statuses: [order_status!]!
        $todayUtc: date!
        $pickupCutoff: timestamptz!
        $limit: Int!
        $offset: Int!
      ) {
        orders(
          where: {
            current_status: { _in: $statuses }
            fulfillment_method: { _neq: pickup }
            _or: [
              { pickup_by: { _lt: $pickupCutoff } }
              { promised_fulfill_by: { _lt: $pickupCutoff } }
              {
                delivery_time_window: {
                  preferred_date: { _lt: $todayUtc }
                }
              }
            ]
          }
          order_by: [{ pickup_by: asc_nulls_last }, { updated_at: asc }]
          limit: $limit
          offset: $offset
        ) {
          id
          order_number
          current_status
          fulfillment_method
          payment_status
          payment_source
          pickup_by
          promised_fulfill_by
          assigned_agent_id
          client { user_id user { preferred_language timezone } }
          business { user_id user { preferred_language } }
          delivery_address { country }
          business_location { address { country } }
          delivery_time_window {
            preferred_date
            time_slot_end
          }
          order_items { id business_inventory_id quantity variant_snapshot }
        }
      }
    `,
      { statuses, todayUtc, pickupCutoff, limit, offset }
    );
    return res.orders ?? [];
  }

  private async queryStorePickupReadyOrders(
    limit: number,
    offset = 0
  ): Promise<CleanupOrderRow[]> {
    const res = await this.hasuraSystemService.executeQuery<{
      orders: CleanupOrderRow[];
    }>(
      `
      query StaleStorePickupOrders($limit: Int!, $offset: Int!) {
        orders(
          where: {
            current_status: { _eq: ready_for_pickup }
            fulfillment_method: { _eq: pickup }
          }
          order_by: [{ updated_at: asc }]
          limit: $limit
          offset: $offset
        ) {
          id
          order_number
          current_status
          fulfillment_method
          payment_status
          payment_source
          updated_at
          client { user_id user { preferred_language timezone } }
          business { user_id user { preferred_language } }
          order_items { id business_inventory_id quantity variant_snapshot }
          order_status_history(
            where: { status: { _eq: ready_for_pickup } }
            order_by: { created_at: asc }
            limit: 1
          ) {
            status
            created_at
          }
        }
      }
    `,
      { limit, offset }
    );
    return res.orders ?? [];
  }

  private async getOrderPaymentFields(
    orderId: string
  ): Promise<Pick<CleanupOrderRow, 'payment_status' | 'payment_source'>> {
    const res = await this.hasuraSystemService.executeQuery<{
      orders_by_pk: {
        payment_status?: string | null;
        payment_source?: string | null;
      } | null;
    }>(
      `query($orderId: uuid!) {
        orders_by_pk(id: $orderId) { payment_status payment_source }
      }`,
      { orderId }
    );
    return {
      payment_status: res.orders_by_pk?.payment_status,
      payment_source: res.orders_by_pk?.payment_source,
    };
  }

  /**
   * CAS: cancel only while still in expectedStatus (payment/agent races).
   * `requireUnpaid` additionally requires payment_status != paid (unpaid auto-cancel).
   */
  private async claimCancelled(
    orderId: string,
    expectedStatus: string,
    reasonId: number,
    notes: string,
    requireUnpaid = false
  ): Promise<boolean> {
    const at = new Date().toISOString();
    const result = await this.hasuraSystemService.executeMutation<{
      update_orders: { affected_rows: number } | null;
    }>(
      `
      mutation CleanupClaimCancel(
        $orderId: uuid!
        $expectedStatus: order_status!
        $at: timestamptz!
        $reasonId: Int!
        $notes: String!
      ) {
        update_orders(
          where: {
            _and: [
              { id: { _eq: $orderId } }
              { current_status: { _eq: $expectedStatus } }
              { merchant_cash_paid_at: { _is_null: true } }
              ${
                requireUnpaid
                  ? `{ _or: [
                { payment_status: { _is_null: true } }
                { payment_status: { _neq: "paid" } }
              ] }`
                  : ''
              }
            ]
          }
          _set: {
            current_status: cancelled
            cancelled_by: "system"
            cancelled_at: $at
            cancellation_reason_id: $reasonId
            cancellation_notes: $notes
            updated_at: $at
          }
        ) { affected_rows }
      }
    `,
      { orderId, expectedStatus, at, reasonId, notes }
    );
    return (result?.update_orders?.affected_rows ?? 0) === 1;
  }

  private async patchPaymentStatus(
    orderId: string,
    paymentStatus: 'cancelled' | 'refunded' | 'paid'
  ): Promise<void> {
    await this.hasuraSystemService.executeMutation(
      `
      mutation CleanupPatchPayment($orderId: uuid!, $paymentStatus: String!) {
        update_orders_by_pk(
          pk_columns: { id: $orderId }
          _set: { payment_status: $paymentStatus, updated_at: "now()" }
        ) { id }
      }
    `,
      { orderId, paymentStatus }
    );
  }

  private async insertSystemHistory(
    orderId: string,
    status: string,
    notes: string
  ): Promise<void> {
    await this.hasuraSystemService.executeMutation(
      `
      mutation CleanupStatusHistory(
        $orderId: uuid!
        $status: order_status!
        $notes: String!
      ) {
        insert_order_status_history(objects: [{
          order_id: $orderId
          status: $status
          notes: $notes
          changed_by_type: "system"
        }]) { affected_rows }
      }
    `,
      { orderId, status, notes }
    );
  }

  private async releaseOrRefundStripe(
    order: CleanupOrderRow
  ): Promise<'cancelled' | 'refunded' | 'paid'> {
    if (order.payment_source !== 'credit_card') return 'cancelled';
    const ps = order.payment_status;
    if (ps === 'authorized' || ps === 'pending') {
      await this.cancelStripeAuth(order);
      return 'cancelled';
    }
    if (ps === 'paid') {
      const refund = await this.stripeRefundService.initiateOrderRefund({
        orderId: order.id,
        orderNumber: order.order_number,
        cancellationFee: 0,
        cancelledBy: 'system',
      });
      if (!refund.success) {
        await this.cancelStripeAuth(order);
        return 'paid';
      }
      if (
        refund.message?.toLowerCase().includes('authorization released') ||
        refund.message?.toLowerCase().includes('already released')
      ) {
        return 'cancelled';
      }
      return 'refunded';
    }
    await this.cancelStripeAuth(order);
    return 'cancelled';
  }

  private async cancelStripeAuth(order: CleanupOrderRow): Promise<void> {
    if (order.payment_source !== 'credit_card') return;
    const ps = order.payment_status;
    if (ps !== 'authorized' && ps !== 'pending') return;
    const result = await this.stripeCaptureService.cancelOrderPaymentIntent({
      orderNumber: order.order_number,
      orderId: order.id,
    });
    if (!result.success && !result.skipped) {
      this.logger.warn(
        `Stripe auth cancel failed for ${order.order_number}: ${result.message}`
      );
    }
  }

  private async runCancelSideEffects(
    order: CleanupOrderRow,
    previousStatus: string,
    notes: string,
    notifyViaStatusUpdated: boolean,
    releaseInventory = true
  ): Promise<void> {
    if (releaseInventory) {
      await this.decrementReservedQuantities(order.order_items || []);
    }
    try {
      await this.orderQueueService.sendOrderCancelledMessage(
        order.id,
        'system',
        notes,
        previousStatus
      );
    } catch (error: any) {
      this.logger.error(
        `order.cancelled SQS failed for ${order.id}: ${error?.message}`
      );
    }
    if (!notifyViaStatusUpdated) return;
    try {
      await this.orderQueueService.sendOrderStatusUpdatedMessage(
        order.id,
        previousStatus,
        'cancelled',
        null
      );
    } catch (error: any) {
      this.logger.error(
        `order.status.updated SQS failed for ${order.id}: ${error?.message}`
      );
    }
  }

  private async decrementReservedQuantities(
    orderItems: CleanupOrderRow['order_items']
  ): Promise<void> {
    const result = await releaseReservedInventory(
      this.hasuraSystemService,
      orderItems
    );
    if (result.skipped > 0) {
      this.logger.warn(
        `Atomic inventory release skipped ${result.skipped} row(s)`
      );
    }
  }

  /**
   * Auto-expire stale Cash at Pickup orders sitting in ready_for_pickup longer
   * than expireHours (default 24h). Releases inventory with zero wallet/refund moves.
   */
  async cancelStaleCashPickupOrders(
    expireHours: number = DEFAULT_CASH_PICKUP_STALE_EXPIRE_HOURS,
    limit = 100
  ): Promise<number> {
    const cutoff = new Date(
      Date.now() - expireHours * 60 * 60 * 1000
    ).toISOString();
    const query = `
      query StaleCashPickupOrders($cutoff: timestamptz!, $limit: Int!, $paymentMethod: String!) {
        orders(
          where: {
            payment_method: { _eq: $paymentMethod }
            current_status: { _eq: ready_for_pickup }
            updated_at: { _lt: $cutoff }
          }
          order_by: { updated_at: asc }
          limit: $limit
        ) {
          id
          order_number
          current_status
          order_items {
            business_inventory_id
            quantity
          }
        }
      }
    `;
    let cancelled = 0;
    try {
      const res = await this.hasuraSystemService.executeQuery(query, {
        cutoff,
        limit,
        paymentMethod: CASH_AT_PICKUP_PAYMENT_METHOD,
      });
      const rows: Array<{
        id: string;
        order_number: string;
        order_items?: Array<{ business_inventory_id: string; quantity: number }>;
      }> = res?.orders ?? [];
      for (const row of rows) {
        try {
          const outcome = await this.cancelUnpaidPendingPaymentAsSystem(
            row.id,
            `Auto-expired uncollected Cash at Pickup order after ${expireHours}h`,
            { allowReadyForPickupUnpaid: true, releaseInventory: true }
          );
          if (!outcome.cancelled) continue;
          cancelled += 1;
        } catch (err: any) {
          this.logger.warn(
            `Failed to auto-expire stale cash pickup order ${row.id}: ${err?.message}`
          );
        }
      }
    } catch (error: any) {
      this.logger.error(
        `Stale Cash at Pickup cleanup query failed: ${error?.message}`
      );
    }
    return cancelled;
  }
}

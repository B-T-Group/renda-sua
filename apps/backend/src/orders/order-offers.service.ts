import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { haversineDistanceKm } from '../common/agent-proximity.util';
import { AgentHoldService } from '../agents/agent-hold.service';
import { CommissionsService } from '../commissions/commissions.service';
import type { Configuration } from '../config/configuration';
import { EligibleAgentsQueryService } from '../delivery-availability/eligible-agents-query.service';
import { AgentCashLedgerService } from './agent-cash-ledger.service';
import { isCashAtDeliveryOrder } from './cash-at-delivery.util';
import { DeliveryConfigService } from '../delivery-configs/delivery-configs.service';
import { normalizeDeliveryCountryCode } from './delivery-pricing.util';
import { resolveDispatchRadiusKm } from './dispatch-radius.util';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PaymentRoutingService } from '../stripe-payments/payment-routing.service';
import { WaitAndExecuteScheduleService } from './wait-and-execute-schedule.service';
import type { OfferDeclineReason, OrderOfferKind } from '../dedicated-agents/dedicated-agents.constants';
import {
  DedicatedDispatchService,
  type DedicatedFallbackOutcome,
} from './dedicated-dispatch.service';
import type { ClaimAssignment } from './dedicated-claim.port';
import { DesignatedFirstService } from './designated-first.service';
import { agentPrefersSlot, slotPrefsFromRow, type AgentSlotPrefRow } from '../dedicated-agents/agent-slot-prefs.util';

/** Final "round" value used to signal the exhaustion check rather than a real dispatch round. */
const EXHAUSTION_CHECK_ROUND = 3;

/** Dedicated agents are offered before round 1, so a decline at round 0 opens round 1 (not 2). */
function nextRoundAfterDecline(dispatchRound: number): number {
  if (dispatchRound < 1) return 1;
  return dispatchRound < 2 ? 2 : EXHAUSTION_CHECK_ROUND;
}

interface OfferOrderDetails {
  id: string;
  order_number: string;
  current_status: string;
  assigned_agent_id: string | null;
  fulfillment_method: string | null;
  currency: string;
  payment_method?: string | null;
  verified_agent_delivery: boolean;
  dispatch_ready_at: string | null;
  dispatch_round: number;
  /** #594: set only when dedicated coverage made delivery possible at checkout. */
  coverage_slot_key?: string | null;
  dispatch_mode?: string | null;
  business_location?: {
    name?: string | null;
    address?: {
      country?: string | null;
      state?: string | null;
      latitude?: number | null;
      longitude?: number | null;
    } | null;
  } | null;
  business?: { name?: string | null } | null;
}

interface CandidateAgent {
  agentId: string;
  userId: string;
  distanceKm: number;
}

interface OfferAddress {
  address_line_1?: string | null;
  city?: string | null;
  state?: string | null;
  latitude?: number | string | null;
  longitude?: number | string | null;
}

interface OfferRow {
  status: string;
  offer_kind?: string | null;
  distance_km: number | string | null;
  estimated_earnings: number | string | null;
  currency: string | null;
  expires_at: string;
  created_at?: string | null;
  order: {
    id: string;
    order_number: string;
    current_status: string;
    assigned_agent_id: string | null;
    business?: { name?: string | null } | null;
    business_location?: {
      name?: string | null;
      address?: OfferAddress | null;
    } | null;
    delivery_address?: OfferAddress | null;
  } | null;
}

function offerWindowSeconds(createdAt: string | null | undefined, expiresAt: string): number {
  if (!createdAt) return 0;
  const seconds = Math.round((new Date(expiresAt).getTime() - new Date(createdAt).getTime()) / 1000);
  return seconds > 0 ? seconds : 0;
}

export interface OfferDetailsResponse {
  success: boolean;
  active: boolean;
  offer: {
    orderId: string;
    orderNumber: string;
    expiresAt: string;
    ttlSeconds: number;
    distanceKm: number | null;
    estimatedEarnings: number | null;
    currency: string | null;
    estimatedDeliveryMinutes: number | null;
    /** #594 G3: dedicated offers show the "Dedicated · {store}" badge. */
    offerKind: OrderOfferKind;
    pickup: {
      businessName: string | null;
      /** #594 G3: business_location.name (the store), additive. */
      locationName: string | null;
      city: string | null;
      state: string | null;
    };
    dropoff: {
      city: string | null;
      state: string | null;
    };
    holdPercentage: number;
    rawHoldAmount: number;
    holdAmount: number;
    ceilingApplied: boolean;
    ceilingXaf: number | null;
    availableBalance: number;
    shortfallXaf: number;
    needsTopUp: boolean;
  } | null;
}

@Injectable()
export class OrderOffersService {
  private readonly logger = new Logger(OrderOffersService.name);

  constructor(
    private readonly hasuraSystemService: HasuraSystemService,
    private readonly commissionsService: CommissionsService,
    private readonly notificationsService: NotificationsService,
    private readonly configService: ConfigService<Configuration>,
    private readonly eligibleAgentsQueryService: EligibleAgentsQueryService,
    private readonly waitAndExecuteScheduleService: WaitAndExecuteScheduleService,
    private readonly deliveryConfigService: DeliveryConfigService,
    private readonly paymentRoutingService: PaymentRoutingService,
    private readonly agentHoldService: AgentHoldService,
    @Optional()
    private readonly dedicatedDispatch?: DedicatedDispatchService,
    @Optional()
    private readonly designatedFirst?: DesignatedFirstService,
    @Optional()
    private readonly agentCashLedgerService?: AgentCashLedgerService
  ) {}

  private get ttlSeconds(): number {
    return this.configService.get('orderOffers')?.ttlSeconds ?? 30;
  }

  private get maxAgents(): number {
    return this.configService.get('orderOffers')?.maxAgents ?? 5;
  }

  private get roundGapSeconds(): number {
    return (
      this.configService.get('orderOffers')?.roundGapSeconds ??
      this.ttlSeconds
    );
  }

  /**
   * Entry point when an order becomes claimable (ready_for_pickup). If the
   * dispatch gate (dispatch_ready_at) is still in the future, this is a
   * no-op: `scheduleAgentDispatchGate` in OrdersService already scheduled
   * the round 1 release via Step Functions. Otherwise dispatch round 1 now.
   */
  async dispatchOrderOffers(orderId: string): Promise<void> {
    try {
      const order = await this.getOrderForOffer(orderId);
      if (!order || !this.isDispatchable(order)) return;

      if (this.isDispatchGateOpen(order)) {
        await this.runDispatchRound(orderId, 1);
      }
    } catch (error) {
      this.logger.error(
        `Failed to dispatch order offers for ${orderId}: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }
  }

  /**
   * Run a single dispatch round (1 = close radius, 2 = wide radius) or the
   * final exhaustion check (round 3). Called directly when the dispatch gate
   * opens immediately, and via the internal endpoint when Step Functions
   * fires a scheduled round-release/exhaustion-check callback. Idempotent on
   * `orders.dispatch_round` so duplicate callbacks are harmless.
   */
  async runDispatchRound(orderId: string, round: number): Promise<void> {
    try {
      const order = await this.getOrderForOffer(orderId);
      // Designated agent first: the gate on an order the designated agent holds checks "Still on it".
      if (
        round === 1 &&
        order?.dispatch_mode === 'designated_first' &&
        order.assigned_agent_id &&
        this.isDispatchGateOpen(order)
      ) {
        await this.designatedFirst?.checkUnconfirmedAtGate(orderId);
        return;
      }
      if (!order || !this.isDispatchable(order)) return;
      if (round === EXHAUSTION_CHECK_ROUND) {
        await this.finalizeIfUnclaimed(order);
        return;
      }
      if (order.dispatch_round >= round) {
        return; // already dispatched (or beyond) this round
      }
      if (round === 1 && (await this.holdForDedicatedFirst(order))) return;

      const pickup = order.business_location?.address;
      const pickupLat = pickup?.latitude ? Number(pickup.latitude) : null;
      const pickupLon = pickup?.longitude ? Number(pickup.longitude) : null;
      if (pickupLat == null || pickupLon == null) {
        this.logger.warn(
          `Order ${orderId} has no pickup coordinates; skipping offer dispatch`
        );
        return;
      }

      const country = normalizeDeliveryCountryCode(
        order.business_location?.address?.country
      );
      const maxDistanceKm = await this.resolveRoundRadiusKm(round, country);
      // Designated agent first: an unanswered early offer stays live through round 1
      // (the designated agent is in the first nearby round); its row is left alone below.
      const keptDesignated =
        round === 1 && order.dispatch_mode === 'designated_first' && this.designatedFirst
          ? await this.designatedFirst.atGate(orderId, this.ttlSeconds)
          : new Set<string>();
      const candidates = (
        await this.findClosestEligibleAgents(order, pickupLat, pickupLon, maxDistanceKm)
      ).filter((c) => !keptDesignated.has(c.agentId));

      await this.markRoundDispatched(orderId, round);
      if (round === 1 && order.coverage_slot_key) {
        await this.dedicatedDispatch?.noteDispatchStarted(orderId, candidates.length);
      }

      if (candidates.length === 0) {
        this.logger.log(
          `No eligible agents within ${maxDistanceKm}km for order ${orderId} round ${round}`
        );
        // #594 PR 5: a confirmed window placed on dedicated coverage falls back
        // to its dedicated agents before the next round / exhaustion.
        const fallback = await this.dedicatedAfterNoNearby(order, round);
        if (fallback.kind === 'auto_assigned') return;
        if (fallback.kind === 'offered' || fallback.kind === 'pending') {
          await this.waitAndExecuteScheduleService.scheduleDispatchRound(
            orderId,
            round === 1 ? 2 : EXHAUSTION_CHECK_ROUND,
            Math.max(this.roundGapSeconds, fallback.waitSeconds)
          );
          return;
        }
        await this.scheduleNextStep(orderId, round);
        return;
      }

      const earnings = await this.estimateEarnings(orderId, order.currency);
      const expiresAt = new Date(
        Date.now() + this.ttlSeconds * 1000
      ).toISOString();

      await this.insertOffers(order, candidates, earnings, expiresAt);
      await this.sendOfferPushes(order, candidates, earnings, expiresAt);
      await this.scheduleNextStep(orderId, round);

      this.logger.log(
        `Dispatched round ${round} (${candidates.length} offer(s), <=${maxDistanceKm}km) for order ${order.order_number}`
      );
    } catch (error) {
      this.logger.error(
        `Failed to run dispatch round ${round} for ${orderId}: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }
  }

  /** Round 1 = round1RadiusKm (default: country checkout radius); round 2 = round2RadiusKm. */
  private async resolveRoundRadiusKm(
    round: number,
    country: string
  ): Promise<number> {
    const offersConfig = this.configService.get('orderOffers');
    const countryRadiusKm =
      await this.deliveryConfigService.getDeliveryAvailabilityRadiusKm(country);
    return resolveDispatchRadiusKm({
      round,
      countryRadiusKm,
      round1RadiusKm: offersConfig?.round1RadiusKm,
      round2RadiusKm: offersConfig?.round2RadiusKm,
    });
  }

  private isDispatchable(order: OfferOrderDetails): boolean {
    return (
      order.current_status === 'ready_for_pickup' &&
      !order.assigned_agent_id &&
      order.fulfillment_method === 'delivery'
    );
  }

  private isDispatchGateOpen(order: OfferOrderDetails): boolean {
    if (!order.dispatch_ready_at) return true;
    return new Date(order.dispatch_ready_at).getTime() <= Date.now();
  }

  /** After round 1 -> schedule round 2. After round 2 -> schedule the exhaustion check. */
  private async scheduleNextStep(
    orderId: string,
    completedRound: number
  ): Promise<void> {
    const nextRound =
      completedRound === 1 ? 2 : EXHAUSTION_CHECK_ROUND;
    await this.waitAndExecuteScheduleService.scheduleDispatchRound(
      orderId,
      nextRound,
      this.roundGapSeconds
    );
  }

  private async markRoundDispatched(
    orderId: string,
    round: number
  ): Promise<void> {
    await this.hasuraSystemService.executeMutation(
      `mutation MarkDispatchRound($id: uuid!, $round: smallint!) {
        update_orders_by_pk(
          pk_columns: { id: $id }
          _set: { dispatch_round: $round, updated_at: "now()" }
        ) { id }
      }`,
      { id: orderId, round }
    );
  }

  /**
   * Called after both dispatch rounds have run. If the order is still
   * unclaimed, mark it exhausted and notify the client with the cancel /
   * switch-to-pickup fallback.
   */
  private async finalizeIfUnclaimed(order: OfferOrderDetails): Promise<void> {
    if (order.dispatch_round < 2) {
      // Round 2 never ran (e.g. round 1 found agents but they let the offer
      // expire without a claim happening via this service); nothing to do
      // beyond what round 2 scheduling already covers.
      return;
    }
    // #594 PR 5: last chance for dedicated agents; live offers push the check back.
    const fallback = await this.dedicatedFallback(order);
    if (fallback.kind === 'auto_assigned') return;
    if (fallback.kind === 'offered' || fallback.kind === 'pending') {
      await this.waitAndExecuteScheduleService.scheduleDispatchRound(
        order.id,
        EXHAUSTION_CHECK_ROUND,
        fallback.waitSeconds
      );
      return;
    }
    await this.markDispatchExhausted(order);
  }

  /** Confirmed scheduled orders with eligible dedicated agents reach the dedicated service. */
  private async dedicatedFallback(order: OfferOrderDetails): Promise<DedicatedFallbackOutcome> {
    if (!this.dedicatedDispatch) return { kind: 'none' };
    return this.dedicatedDispatch.fallback(order.id);
  }

  /** Round 1 already tried the dedicated agents first (`holdForDedicatedFirst`); don't repeat it. */
  private async dedicatedAfterNoNearby(order: OfferOrderDetails, round: number): Promise<DedicatedFallbackOutcome> {
    if (round === 1 && order.dispatch_mode !== 'designated_first') return { kind: 'none' };
    return this.dedicatedFallback(order);
  }

  /**
   * Dedicated agents get the order before nearby agents. Round 1 is held back while their
   * offer is live (or they were auto-assigned) and re-runs when it is answered or lapses.
   * `designated_first` orders already offered them at ready; `atGate` carries those on.
   */
  private async holdForDedicatedFirst(order: OfferOrderDetails): Promise<boolean> {
    if (order.dispatch_mode === 'designated_first') return false;
    const outcome = await this.dedicatedFallback(order);
    if (outcome.kind === 'auto_assigned') return true;
    if (outcome.kind !== 'offered' && outcome.kind !== 'pending') return false;
    await this.waitAndExecuteScheduleService.scheduleDispatchRound(order.id, 1, outcome.waitSeconds);
    return true;
  }

  /** #594: accepting a dedicated offer re-checks eligibility and returns the assignment stamp. */
  async dedicatedAcceptAssignment(orderId: string, agentId: string): Promise<ClaimAssignment | undefined> {
    return this.dedicatedDispatch?.acceptAssignment(orderId, agentId);
  }

  private async markDispatchExhausted(order: OfferOrderDetails): Promise<void> {
    const exhaustedAt = new Date().toISOString();
    // Guard on dispatch_exhausted_at still being null so duplicate exhaustion
    // callbacks (SFN retries, re-POSTs to the internal endpoint) can't send
    // the client a second "no agent found" push/message for the same order.
    const result = await this.hasuraSystemService
      .executeMutation<{
        update_orders: { affected_rows: number } | null;
      }>(
        `mutation MarkDispatchExhausted($id: uuid!, $at: timestamptz!) {
          update_orders(
            where: { id: { _eq: $id }, dispatch_exhausted_at: { _is_null: true } }
            _set: { dispatch_exhausted_at: $at, updated_at: "now()" }
          ) { affected_rows }
        }`,
        { id: order.id, at: exhaustedAt }
      )
      .catch(() => null);
    if (!result?.update_orders?.affected_rows) return;
    this.logger.warn(
      `Dispatch exhausted for order ${order.order_number}; notifying client`
    );
    await this.notifyClientNoAgentFound(order).catch((error) =>
      this.logger.warn(
        `notifyClientNoAgentFound failed for ${order.id}: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
    );
  }

  private async notifyClientNoAgentFound(
    order: OfferOrderDetails
  ): Promise<void> {
    const client = await this.getClientForNoAgentNotice(order.id);
    if (!client?.userId) return;
    const canSwitchToPickup = await this.businessSupportsPickup(order);
    await this.insertNoAgentUserMessage(order, client.userId, canSwitchToPickup);
    await this.notificationsService.sendOrderNoAgentPush({
      clientUserId: client.userId,
      orderId: order.id,
      orderNumber: order.order_number,
      preferredLanguage: client.preferredLanguage,
      canSwitchToPickup,
    });
  }

  private async insertNoAgentUserMessage(
    order: OfferOrderDetails,
    clientUserId: string,
    canSwitchToPickup: boolean
  ): Promise<void> {
    const message = JSON.stringify({
      i18nKey: 'orders.noAgentFound.message',
      params: { orderNumber: order.order_number },
    });
    await this.hasuraSystemService.executeMutation(
      `mutation InsertNoAgentMessage(
        $userId: uuid!
        $entityId: uuid!
        $message: String!
        $payload: jsonb!
      ) {
        insert_user_messages_one(object: {
          user_id: $userId
          entity_type: order
          entity_id: $entityId
          message: $message
          message_type: DELIVERY_NO_AGENT
          message_payload: $payload
          is_immutable: true
        }) { id }
      }`,
      {
        userId: clientUserId,
        entityId: order.id,
        message,
        payload: {
          orderId: order.id,
          orderNumber: order.order_number,
          canSwitchToPickup,
        },
      }
    );
  }

  private async getClientForNoAgentNotice(orderId: string): Promise<{
    userId: string | null;
    preferredLanguage: string | null;
  } | null> {
    const query = `
      query ClientForNoAgent($orderId: uuid!) {
        orders_by_pk(id: $orderId) {
          client {
            user_id
            user { preferred_language }
          }
        }
      }
    `;
    const result = await this.hasuraSystemService.executeQuery<{
      orders_by_pk: {
        client?: {
          user_id?: string | null;
          user?: { preferred_language?: string | null } | null;
        } | null;
      } | null;
    }>(query, { orderId });
    const client = result?.orders_by_pk?.client;
    if (!client) return null;
    return {
      userId: client.user_id ?? null,
      preferredLanguage: client.user?.preferred_language ?? null,
    };
  }

  private async businessSupportsPickup(
    order: OfferOrderDetails
  ): Promise<boolean> {
    const query = `
      query OrderItemsPickupEligibility($orderId: uuid!) {
        order_items(where: { order_id: { _eq: $orderId } }) {
          business_inventory {
            item { pay_at_pickup_enabled }
          }
        }
      }
    `;
    const result = await this.hasuraSystemService.executeQuery<{
      order_items: Array<{
        business_inventory?: {
          item?: { pay_at_pickup_enabled?: boolean | null } | null;
        } | null;
      }>;
    }>(query, { orderId: order.id });
    const items = result?.order_items ?? [];
    if (items.length === 0) return false;
    return items.every(
      (oi) => oi.business_inventory?.item?.pay_at_pickup_enabled === true
    );
  }

  /**
   * After an order is assigned to an agent (via offer accept or normal claim),
   * mark the winner's offer accepted, cancel the remaining offers, and push a
   * dismissal to the other agents so their offer screens close.
   */
  async handleOrderAssigned(
    orderId: string,
    winnerAgentId: string
  ): Promise<void> {
    try {
      let winnerUserId: string | null = null;
      try {
        winnerUserId = await this.getAgentUserId(winnerAgentId);
      } catch (error) {
        this.logger.warn(
          `Could not resolve winner user for agent ${winnerAgentId}: ${
            error instanceof Error ? error.message : String(error)
          }`
        );
      }
      await this.markWinnerOffer(orderId, winnerAgentId);
      const losers = await this.cancelSiblingOffers(orderId, winnerAgentId);
      const notified = new Set<string>();
      await Promise.all(
        losers.map((row) => {
          const userId = row.user_id;
          if (!userId || userId === winnerUserId || notified.has(userId)) {
            return Promise.resolve();
          }
          notified.add(userId);
          return this.notificationsService
            .sendOrderOfferCancelledPush({
              userId,
              title: 'Delivery already taken',
              body: 'Another courier accepted this delivery first.',
              orderId,
            })
            .catch(() => undefined);
        })
      );
    } catch (error) {
      this.logger.warn(
        `Failed to finalize offers for assigned order ${orderId}: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }
  }

  /**
   * Returns the caller's active (offered, non-expired) offer for an order, or
   * null. Used to gate the accept endpoint.
   */
  async getActiveOfferForAgent(
    orderId: string,
    agentId: string
  ): Promise<{ id: string; expires_at: string; offer_kind?: string | null } | null> {
    const query = `
      query ActiveOffer($orderId: uuid!, $agentId: uuid!, $now: timestamptz!) {
        order_offers(
          where: {
            _and: [
              { order_id: { _eq: $orderId } }
              { agent_id: { _eq: $agentId } }
              { _or: [
                { agent: { is_internal: { _eq: true } } }
                { order: { payment_method: { _is_null: true } } }
                { order: { payment_method: { _neq: "cash_at_delivery" } } }
              ] }
              { status: { _eq: "offered" } }
              { expires_at: { _gt: $now } }
            ]
          }
          limit: 1
        ) {
          id
          expires_at
          offer_kind
        }
      }
    `;
    const result = await this.hasuraSystemService.executeQuery(query, {
      orderId,
      agentId,
      now: new Date().toISOString(),
    });
    return result?.order_offers?.[0] ?? null;
  }

  /**
   * Build the full offer payload the mobile offer screen renders. Re-validates
   * that the offer is still live (offered, not expired, order still claimable).
   */
  async getOfferDetailsForAgent(
    orderId: string,
    agentId: string
  ): Promise<OfferDetailsResponse> {
    const query = `
      query OfferDetails($orderId: uuid!, $agentId: uuid!) {
        order_offers(
          where: {
            _and: [
              { order_id: { _eq: $orderId } }
              { agent_id: { _eq: $agentId } }
              { _or: [
                { agent: { is_internal: { _eq: true } } }
                { order: { payment_method: { _is_null: true } } }
                { order: { payment_method: { _neq: "cash_at_delivery" } } }
              ] }
            ]
          }
          limit: 1
        ) {
          status
          distance_km
          estimated_earnings
          currency
          expires_at
          created_at
          offer_kind
          order {
            id
            order_number
            current_status
            assigned_agent_id
            subtotal
            business_id
            business {
              name
            }
            business_location {
              name
              address {
                address_line_1
                city
                state
                latitude
                longitude
              }
            }
            delivery_address {
              city
              state
              latitude
              longitude
            }
          }
        }
      }
    `;
    const result = await this.hasuraSystemService.executeQuery(query, {
      orderId,
      agentId,
    });
    return this.mapOfferRow(result?.order_offers?.[0], agentId);
  }

  /**
   * Returns the caller's most recent active offer (across all orders) so the
   * app can surface a pending offer on open, regardless of active persona.
   */
  async getPendingOfferForAgent(agentId: string): Promise<OfferDetailsResponse> {
    const query = `
      query PendingOffer($agentId: uuid!, $now: timestamptz!) {
        order_offers(
          where: {
            _and: [
              { agent_id: { _eq: $agentId } }
              { status: { _eq: "offered" } }
              { expires_at: { _gt: $now } }
              { order: { current_status: { _eq: "ready_for_pickup" } } }
              { order: { assigned_agent_id: { _is_null: true } } }
              { _or: [
                { agent: { is_internal: { _eq: true } } }
                { order: { payment_method: { _is_null: true } } }
                { order: { payment_method: { _neq: "cash_at_delivery" } } }
              ] }
            ]
          }
          order_by: { created_at: desc }
          limit: 1
        ) {
          status
          distance_km
          estimated_earnings
          currency
          expires_at
          created_at
          offer_kind
          order {
            id
            order_number
            current_status
            assigned_agent_id
            subtotal
            business_id
            business {
              name
            }
            business_location {
              name
              address {
                address_line_1
                city
                state
                latitude
                longitude
              }
            }
            delivery_address {
              city
              state
              latitude
              longitude
            }
          }
        }
      }
    `;
    const result = await this.hasuraSystemService.executeQuery(query, {
      agentId,
      now: new Date().toISOString(),
    });
    return this.mapOfferRow(result?.order_offers?.[0], agentId);
  }

  /** Map a raw order_offers row (with joined order) to the offer payload. */
  private async mapOfferRow(
    row: OfferRow | undefined,
    agentId: string
  ): Promise<OfferDetailsResponse> {
    if (!row || !row.order) {
      return { success: true, active: false, offer: null };
    }

    const order = row.order;
    const expired = new Date(row.expires_at).getTime() <= Date.now();
    const active =
      row.status === 'offered' &&
      !expired &&
      order.current_status === 'ready_for_pickup' &&
      !order.assigned_agent_id;

    const pickupAddr = order.business_location?.address;
    const dropoffAddr = order.delivery_address;
    const estimatedDeliveryMinutes = this.estimateDeliveryMinutes(
      pickupAddr,
      dropoffAddr
    );

    const subtotal = (order as any).subtotal || 0;
    const businessId = (order as any).business_id || null;
    const rail = businessId
      ? await this.paymentRoutingService.resolveRailForBusiness(businessId)
      : 'mobile_money';

    const holdResult = await this.agentHoldService.resolveOrderHoldWithCeiling(
      subtotal,
      agentId,
      rail
    );

    const agentUserQuery = `
      query GetAgentUser($agentId: uuid!) {
        agents_by_pk(id: $agentId) {
          user_id
        }
      }
    `;
    const agentUserResult = await this.hasuraSystemService.executeQuery(
      agentUserQuery,
      { agentId }
    );
    const userId = agentUserResult?.agents_by_pk?.user_id;

    let availableBalance = 0;
    if (userId && row.currency) {
      try {
        const account = await this.hasuraSystemService.getAccount(
          userId,
          row.currency
        );
        availableBalance = Number(account?.available_balance ?? 0);
      } catch (error: any) {
        this.logger.warn(
          `Failed to fetch account for user ${userId}, currency ${row.currency}: ${error?.message}`
        );
      }
    }

    const shortfallXaf = Math.max(0, holdResult.holdAmount - availableBalance);
    const needsTopUp = shortfallXaf > 0;

    return {
      success: true,
      active,
      offer: {
        orderId: order.id,
        orderNumber: order.order_number,
        expiresAt: row.expires_at,
        ttlSeconds: offerWindowSeconds(row.created_at, row.expires_at),
        distanceKm: row.distance_km != null ? Number(row.distance_km) : null,
        estimatedEarnings:
          row.estimated_earnings != null
            ? Number(row.estimated_earnings)
            : null,
        currency: row.currency ?? null,
        estimatedDeliveryMinutes,
        offerKind: row.offer_kind === 'dedicated' ? 'dedicated' : 'standard',
        pickup: {
          businessName:
            order.business_location?.name || order.business?.name || null,
          locationName: order.business_location?.name || null,
          city: pickupAddr?.city ?? null,
          state: pickupAddr?.state ?? null,
        },
        dropoff: {
          city: dropoffAddr?.city ?? null,
          state: dropoffAddr?.state ?? null,
        },
        holdPercentage: holdResult.holdPercentage,
        rawHoldAmount: holdResult.rawHoldAmount,
        holdAmount: holdResult.holdAmount,
        ceilingApplied: holdResult.ceilingApplied,
        ceilingXaf: holdResult.ceilingXaf,
        availableBalance,
        shortfallXaf,
        needsTopUp,
      },
    };
  }

  private estimateDeliveryMinutes(
    pickupAddr: OfferAddress | null | undefined,
    dropoffAddr: OfferAddress | null | undefined
  ): number | null {
    const pLat = pickupAddr?.latitude ? Number(pickupAddr.latitude) : null;
    const pLon = pickupAddr?.longitude ? Number(pickupAddr.longitude) : null;
    const dLat = dropoffAddr?.latitude ? Number(dropoffAddr.latitude) : null;
    const dLon = dropoffAddr?.longitude ? Number(dropoffAddr.longitude) : null;
    if (pLat == null || pLon == null || dLat == null || dLon == null) {
      return null;
    }
    const distanceKm = haversineDistanceKm(pLat, pLon, dLat, dLon);
    // Assume ~25 km/h average in-city speed plus a 10 minute handling buffer.
    return Math.round((distanceKm / 25) * 60) + 10;
  }

  /**
   * Mark the caller's offer as declined. #594: a dedicated offer also records
   * the agent's reason (null when none was given); a standard offer is unchanged.
   */
  async declineOffer(
    orderId: string,
    agentId: string,
    reason: OfferDeclineReason | null = null
  ): Promise<void> {
    const mutation = `
      mutation DeclineOffer($orderId: uuid!, $agentId: uuid!, $reason: String) {
        dedicated: update_order_offers(
          where: {
            _and: [
              { order_id: { _eq: $orderId } }
              { agent_id: { _eq: $agentId } }
              { status: { _eq: "offered" } }
              { offer_kind: { _eq: "dedicated" } }
            ]
          }
          _set: { status: "declined", responded_at: "now()", decline_reason: $reason }
        ) {
          affected_rows
        }
        standard: update_order_offers(
          where: {
            _and: [
              { order_id: { _eq: $orderId } }
              { agent_id: { _eq: $agentId } }
              { status: { _eq: "offered" } }
              { offer_kind: { _neq: "dedicated" } }
            ]
          }
          _set: { status: "declined", responded_at: "now()" }
        ) {
          affected_rows
        }
      }
    `;
    const result = await this.hasuraSystemService.executeMutation<{
      dedicated?: { affected_rows: number } | null;
    }>(mutation, {
      orderId,
      agentId,
      reason,
    });
    if ((result?.dedicated?.affected_rows ?? 0) > 0) {
      this.dedicatedDispatch?.onOfferDeclined(orderId, agentId, reason);
      this.designatedFirst?.onEarlyDecline(orderId, agentId, reason);
      await this.advanceAfterDedicatedDecline(orderId);
    }
  }

  /**
   * #664: "Can't take this". A declined dedicated offer releases the order to the next
   * dispatch step right away instead of waiting out the scheduled round/exhaustion callback,
   * but only once no other offer (a sibling dedicated agent or a standard one) is still
   * live. The step is `runDispatchRound`, so it is idempotent on `orders.dispatch_round`
   * and the later scheduled callbacks stay harmless no-ops. The declined agent is excluded
   * from every later dedicated send. Never throws: the decline itself already succeeded.
   */
  private async advanceAfterDedicatedDecline(orderId: string): Promise<void> {
    try {
      const order = await this.getOrderForOffer(orderId);
      if (!order || !this.isDispatchable(order)) return;
      const live = await this.hasuraSystemService.executeQuery<{
        order_offers: Array<{ agent_id: string }>;
      }>(
        `query DeclineLiveOffers($orderId: uuid!, $now: timestamptz!) {
          order_offers(
            where: {
              order_id: { _eq: $orderId }
              status: { _eq: "offered" }
              expires_at: { _gt: $now }
            }
            limit: 1
          ) { agent_id }
        }`,
        { orderId, now: new Date().toISOString() }
      );
      if ((live?.order_offers ?? []).length > 0) return;
      // Designated agent first: an early decline before the gate waits for it; at/after it, round 1.
      const designated = this.designatedFirst?.decideAfterDecline(order) ?? 'legacy';
      if (designated === 'wait') return;
      if (designated === 'round1') {
        await this.runDispatchRound(orderId, 1);
        return;
      }
      if (!this.isDispatchGateOpen(order)) return;
      await this.runDispatchRound(orderId, nextRoundAfterDecline(order.dispatch_round));
    } catch (error) {
      this.logger.warn(
        `Dispatch advance after dedicated decline failed for ${orderId}: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }
  }

  /**
   * The caller's accept lost (ALREADY_ASSIGNED). #594 DEV QA F1: only when the order is
   * now another agent's does the offer close, as `cancelled` (the same state
   * cancelSiblingOffers gives a sibling, "Taken by another agent"), never `expired`.
   * When the order is the caller's own (a duplicate accept racing its winning one), the
   * offer is left for handleOrderAssigned to mark `accepted`; expiring it here first
   * made the winner's row end up `expired`.
   */
  async markOfferLost(orderId: string, agentId: string): Promise<void> {
    const mutation = `
      mutation LoseOffer($orderId: uuid!, $agentId: uuid!) {
        update_order_offers(
          where: {
            _and: [
              { order_id: { _eq: $orderId } }
              { agent_id: { _eq: $agentId } }
              { status: { _eq: "offered" } }
              { order: { assigned_agent_id: { _is_null: false, _neq: $agentId } } }
            ]
          }
          _set: { status: "cancelled", responded_at: "now()" }
        ) {
          affected_rows
        }
      }
    `;
    await this.hasuraSystemService.executeMutation(mutation, {
      orderId,
      agentId,
    });
  }

  private async getOrderForOffer(
    orderId: string
  ): Promise<OfferOrderDetails | null> {
    const query = `
      query OfferOrder($orderId: uuid!) {
        orders_by_pk(id: $orderId) {
          id
          order_number
          current_status
          assigned_agent_id
          fulfillment_method
          currency
          payment_method
          verified_agent_delivery
          dispatch_ready_at
          dispatch_round
          coverage_slot_key
          dispatch_mode
          business {
            name
          }
          business_location {
            name
            address {
              country
              state
              latitude
              longitude
            }
          }
        }
      }
    `;
    const result = await this.hasuraSystemService.executeQuery(query, {
      orderId,
    });
    return result?.orders_by_pk ?? null;
  }

  private async findClosestEligibleAgents(
    order: OfferOrderDetails,
    pickupLat: number,
    pickupLon: number,
    maxDistanceKm: number
  ): Promise<CandidateAgent[]> {
    const businessCountry = order.business_location?.address?.country;
    const businessState = order.business_location?.address?.state;

    const isCashDelivery = isCashAtDeliveryOrder(order);
    const candidates = await this.eligibleAgentsQueryService.findEligibleAgents(
      {
        originLat: pickupLat,
        originLon: pickupLon,
        targetCountry: businessCountry ?? '',
        targetState: businessState ?? '',
        internalOnly: order.verified_agent_delivery || isCashDelivery,
        maxDistanceKm,
      }
    );

    const owedBlocked =
      isCashDelivery && this.agentCashLedgerService && candidates.length > 0
        ? await this.agentCashLedgerService.getBlockedAgentIds(
            candidates.map((c) => c.agentId),
            order.currency || 'XAF'
          )
        : new Set<string>();

    // #594 PR 6: an agent who declined its dedicated offer or released its auto-assignment isn't offered it again.
    const excluded = await this.dedicatedDeclinedAgentIds(order.id);
    const eligible: CandidateAgent[] = candidates
      .filter(
        (c) =>
          c.userId != null &&
          !excluded.has(c.agentId) &&
          !owedBlocked.has(c.agentId)
      )
      .map((c) => ({
        agentId: c.agentId,
        userId: c.userId as string,
        distanceKm: c.distanceKm,
      }));

    const withPushToken = await this.filterAgentsWithPushToken(eligible);
    const ranked = await this.rankByPickupReliability(withPushToken);
    const pool = await this.applySlotPreference(order.id, ranked);
    return pool.slice(0, this.maxAgents);
  }

  /**
   * #594 addendum AC-P7/P8/P10/P11: for a scheduled order, offer only agents who
   * prefer its store-local slot and haven't already passed on it. When that
   * leaves nobody (empty, or every preferred agent declined/expired), fall back
   * silently to the unfiltered pool. ASAP / unresolved slot -> unchanged.
   * Prefs are read at offer time, so a change only affects new offers (AC-P12).
   */
  private async applySlotPreference(orderId: string, ranked: CandidateAgent[]): Promise<CandidateAgent[]> {
    if (ranked.length === 0 || !this.dedicatedDispatch) return ranked;
    const slotKey = await this.dedicatedDispatch.scheduledSlotKey(orderId);
    if (!slotKey) return ranked;
    try {
      const res = await this.hasuraSystemService.executeQuery<{
        agents: Array<AgentSlotPrefRow & { id: string }>;
        order_offers: Array<{ agent_id: string }>;
      }>(
        `query AgentSlotPrefsForOffer($ids: [uuid!]!, $orderId: uuid!) {
          agents(where: { id: { _in: $ids } }) { id pref_morning pref_afternoon pref_evening }
          order_offers(where: { order_id: { _eq: $orderId }, status: { _in: [declined, expired] } }) { agent_id }
        }`,
        { ids: ranked.map((c) => c.agentId), orderId }
      );
      const prefersById = new Map(
        (res?.agents ?? []).map((a) => [a.id, agentPrefersSlot(slotPrefsFromRow(a), slotKey)])
      );
      const passed = new Set((res?.order_offers ?? []).map((o) => o.agent_id));
      const preferring = ranked.filter((c) => prefersById.get(c.agentId) ?? true);
      const fresh = preferring.filter((c) => !passed.has(c.agentId));
      this.dedicatedDispatch.notePrefSlotPoolSize(orderId, slotKey, 'scheduled', fresh.length);
      if (fresh.length > 0) return fresh;
      this.dedicatedDispatch.notePrefSlotFallback(orderId, slotKey, preferring.length > 0 ? 'all_declined' : 'empty');
      return ranked;
    } catch (error) {
      // Fail open: prefs never stop an order from being offered (AC-P10).
      this.logger.warn(
        `Slot preference filter failed for ${orderId}: ${error instanceof Error ? error.message : String(error)}`
      );
      return ranked;
    }
  }

  private async dedicatedDeclinedAgentIds(orderId: string): Promise<Set<string>> {
    const res = await this.hasuraSystemService.executeQuery<{
      order_offers: Array<{ agent_id: string }>;
    }>(
      `query DedicatedDeclinedAgents($orderId: uuid!) {
        order_offers(
          where: {
            order_id: { _eq: $orderId }
            offer_kind: { _eq: "dedicated" }
            status: { _eq: declined }
          }
        ) { agent_id }
      }`,
      { orderId }
    );
    return new Set((res?.order_offers ?? []).map((o) => o.agent_id));
  }

  /** Prefer closer agents; among similar distance, prefer higher pickup reliability. */
  private async rankByPickupReliability(
    candidates: CandidateAgent[]
  ): Promise<CandidateAgent[]> {
    if (candidates.length === 0) return [];
    const res = await this.hasuraSystemService.executeQuery(
      `query AgentPickupRel($ids: [uuid!]!) {
        agents(where: { id: { _in: $ids } }) {
          id pickup_reliability_score
        }
      }`,
      { ids: candidates.map((c) => c.agentId) }
    );
    const scoreById = new Map<string, number>(
      ((res.agents || []) as Array<{ id: string; pickup_reliability_score?: number }>).map(
        (a) => [a.id, Number(a.pickup_reliability_score ?? 100)]
      )
    );
    const eligible = candidates.filter(
      (c) => (scoreById.get(c.agentId) ?? 100) >= 40
    );
    const pool = eligible.length > 0 ? eligible : candidates;
    return pool.sort((a, b) => {
      const distDiff = a.distanceKm - b.distanceKm;
      if (Math.abs(distDiff) > 0.5) return distDiff;
      return (
        (scoreById.get(b.agentId) ?? 100) - (scoreById.get(a.agentId) ?? 100)
      );
    });
  }

  private async filterAgentsWithPushToken(
    candidates: CandidateAgent[]
  ): Promise<CandidateAgent[]> {
    if (candidates.length === 0) return [];
    const userIds = candidates.map((c) => c.userId);
    const query = `
      query PushTokens($userIds: [uuid!]!) {
        mobile_push_tokens(where: { user_id: { _in: $userIds } }) {
          user_id
        }
      }
    `;
    const result = await this.hasuraSystemService.executeQuery(query, {
      userIds,
    });
    const rows = (result?.mobile_push_tokens as Array<{ user_id: string }>) ?? [];
    const usersWithToken = new Set(rows.map((r) => r.user_id));
    return candidates.filter((c) => usersWithToken.has(c.userId));
  }

  private async estimateEarnings(
    orderId: string,
    fallbackCurrency: string
  ): Promise<{ amount: number | null; currency: string }> {
    try {
      const earnings = await this.commissionsService.calculateAgentEarnings(
        orderId,
        true
      );
      return {
        amount: earnings.totalEarnings,
        currency: earnings.currency ?? fallbackCurrency,
      };
    } catch (error) {
      this.logger.warn(
        `Failed to estimate earnings for order ${orderId}: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
      return { amount: null, currency: fallbackCurrency };
    }
  }

  private async insertOffers(
    order: OfferOrderDetails,
    candidates: CandidateAgent[],
    earnings: { amount: number | null; currency: string },
    expiresAt: string
  ): Promise<void> {
    const offeredAt = new Date().toISOString();
    const objects = candidates.map((c) => ({
      order_id: order.id,
      agent_id: c.agentId,
      user_id: c.userId,
      status: 'offered',
      distance_km: Number(c.distanceKm.toFixed(3)),
      estimated_earnings: earnings.amount,
      currency: earnings.currency,
      expires_at: expiresAt,
      created_at: offeredAt,
    }));
    const mutation = `
      mutation UpsertOffers($objects: [order_offers_insert_input!]!) {
        insert_order_offers(
          objects: $objects
          on_conflict: {
            constraint: order_offers_order_agent_unique
            update_columns: [
              status
              distance_km
              estimated_earnings
              currency
              expires_at
              created_at
              responded_at
            ]
          }
        ) {
          affected_rows
        }
      }
    `;
    const objectsWithResetResponse = objects.map((o) => ({
      ...o,
      responded_at: null,
    }));
    await this.hasuraSystemService.executeMutation(mutation, {
      objects: objectsWithResetResponse,
    });
  }

  private async sendOfferPushes(
    order: OfferOrderDetails,
    candidates: CandidateAgent[],
    earnings: { amount: number | null; currency: string },
    expiresAt: string
  ): Promise<void> {
    const businessName =
      order.business_location?.name || order.business?.name || 'a store';
    await Promise.all(
      candidates.map((c) => {
        const distance = c.distanceKm.toFixed(1);
        const earningsText =
          earnings.amount != null
            ? ` - Est. ${Math.round(earnings.amount)} ${earnings.currency}`
            : '';
        return this.notificationsService
          .sendOrderOfferPush({
            userId: c.userId,
            title: 'New delivery available',
            body: `Pickup: ${businessName} (${distance} km away)${earningsText} - Only claim if you can head there now to pick up - Tap to respond`,
            orderId: order.id,
            expiresAt,
            ttlSeconds: this.ttlSeconds,
          })
          .catch(() => undefined);
      })
    );
  }

  /**
   * Cancel all outstanding offers for an order (e.g. when the client switches
   * to pickup or cancels while dispatch is exhausted).
   */
  async cancelAllOffers(orderId: string): Promise<void> {
    await this.hasuraSystemService.executeMutation(
      `mutation CancelAllOffers($orderId: uuid!) {
        update_order_offers(
          where: { order_id: { _eq: $orderId }, status: { _eq: "offered" } }
          _set: { status: "cancelled", responded_at: "now()" }
        ) { affected_rows }
      }`,
      { orderId }
    );
  }

  private async getAgentUserId(agentId: string): Promise<string | null> {
    const result = await this.hasuraSystemService.executeQuery<{
      agents_by_pk: { user_id: string } | null;
    }>(
      `query AgentUser($id: uuid!) {
        agents_by_pk(id: $id) { user_id }
      }`,
      { id: agentId }
    );
    return result?.agents_by_pk?.user_id ?? null;
  }

  private async markWinnerOffer(
    orderId: string,
    winnerAgentId: string
  ): Promise<void> {
    const mutation = `
      mutation AcceptOffer($orderId: uuid!, $agentId: uuid!) {
        update_order_offers(
          where: {
            _and: [
              { order_id: { _eq: $orderId } }
              { agent_id: { _eq: $agentId } }
              { status: { _eq: "offered" } }
              # QA #607 N2: a dedicated offer is accepted only by a stamped dedicated claim.
              {
                _or: [
                  { offer_kind: { _neq: "dedicated" } }
                  { order: { assignment_source: { _eq: "dedicated_offer" } } }
                ]
              }
            ]
          }
          _set: { status: "accepted", responded_at: "now()" }
        ) {
          affected_rows
          returning { offer_kind }
        }
        # Runs after the update above: the winner's offers still open are dedicated
        # offers the claim didn't stamp; close them so they stop counting as load.
        unstamped: update_order_offers(
          where: {
            _and: [
              { order_id: { _eq: $orderId } }
              { agent_id: { _eq: $agentId } }
              { status: { _eq: "offered" } }
            ]
          }
          _set: { status: "cancelled", responded_at: "now()" }
        ) {
          affected_rows
        }
      }
    `;
    const result = await this.hasuraSystemService.executeMutation<{
      update_order_offers?: { returning?: Array<{ offer_kind?: string | null }> } | null;
    }>(mutation, {
      orderId,
      agentId: winnerAgentId,
    });
    if (result?.update_order_offers?.returning?.some((r) => r.offer_kind === 'dedicated')) {
      this.dedicatedDispatch?.onOfferAccepted(orderId, winnerAgentId);
    }
  }

  private async cancelSiblingOffers(
    orderId: string,
    winnerAgentId: string
  ): Promise<Array<{ user_id: string }>> {
    const mutation = `
      mutation CancelSiblingOffers($orderId: uuid!, $agentId: uuid!) {
        update_order_offers(
          where: {
            _and: [
              { order_id: { _eq: $orderId } }
              { agent_id: { _neq: $agentId } }
              { status: { _eq: "offered" } }
            ]
          }
          _set: { status: "cancelled", responded_at: "now()" }
        ) {
          returning {
            user_id
          }
        }
      }
    `;
    const result = await this.hasuraSystemService.executeMutation(mutation, {
      orderId,
      agentId: winnerAgentId,
    });
    return result?.update_order_offers?.returning ?? [];
  }

}

import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { AiImageCleanupService } from '../ai-image-cleanup/ai-image-cleanup.service';
import { PermissionService } from '../auth/permission.service';
import { BusinessLocationTransferService } from '../business-items/business-location-transfer.service';
import { isDefaultOperatingHours } from '../common/operating-hours.util';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { HasuraUserService } from '../hasura/hasura-user.service';
import { OrdersService } from '../orders/orders.service';
import { PlatformPermissions } from '../rbac/platform-permissions';
import { RbacService } from '../rbac/rbac.service';
import { ID_DOCUMENT_TYPE_NAMES, parseIdRejectionReason } from '../services/upload.service';
import { PaymentRoutingService } from '../stripe-payments/payment-routing.service';
import { loadBoostEligibility, type BoostEligibility } from '../business-boosts/boost-eligibility';
import { StripeConnectService } from '../stripe-payments/stripe-connect.service';
import { isActivePersona } from '../users/persona.util';
import {
  HANDOVER_BOOKING_STATUSES,
  NON_SALE_ORDER_STATUSES,
  RETURN_BOOKING_STATUSES,
  finiteAggregate,
  last7DaysWindow,
} from './dashboard-today.util';

export interface TopViewedProductDto {
  inventoryItemId: string;
  itemId: string;
  itemName: string;
  imageUrl: string | null;
  viewsCount: number;
}

export interface DashboardAggregatesDto {
  ordersTotal: number;
  ordersByStatus: Record<string, number>;
  /** Pay-at-delivery cash exceptions awaiting business mobile reconciliation. */
  pendingCashReconciliationCount: number;
  itemCount: number;
  rentalItemCount: number;
  locationCount: number;
  inventoryCount: number;
  pendingFailedDeliveriesCount: number;
  /** Distinct clients who ordered or rented from this business. */
  uniqueClientCount: number;
  /** Unique product viewers (item × viewer rows) across active inventory. */
  totalProductViews: number;
  /** Product view events with last_viewed_at in the last 7 days. */
  productViewsLast7d: number;
  /**
   * Shopper likes (user_item_likes) across the business's active sale items,
   * all time. Sum of the cached items.likes_count.
   */
  totalItemLikes: number;
  /** Null while pickup decline is off, so the insights card stays hidden. */
  conditionDeclines90d?: number | null;
  pickupsReached90d?: number | null;
  topViewedProducts: TopViewedProductDto[];
  /** Approved sell items (moderation approved). */
  approvedItemCount: number;
  /** Approved active rental listings. */
  approvedRentalCount: number;
  /** Any active location has a non-empty logo_url. */
  hasLogo: boolean;
  /** Any active location has customized (non-default) operating hours. */
  hasOperatingHours: boolean;
  /** Latest catalog item/rental created_at for this business. */
  lastCatalogItemAt: string | null;
  /** Active items with images that have not been AI-cleaned. */
  itemsNeedingAiCleanupCount: number;
  /** Items + rental listings awaiting moderation. */
  pendingItemCount: number;
  /** Items + rental listings declined by moderation. */
  rejectedItemCount: number;
  /** Rental listings awaiting moderation (subset of pendingItemCount). */
  pendingRentalCount: number;
  /** Rental listings declined by moderation (subset of rejectedItemCount). */
  rejectedRentalCount: number;
  /**
   * Id of the declined sale item when exactly one sale item is declined (and
   * no more), so Home can open it directly. Null when there are none or many.
   */
  rejectedItemId: string | null;
  /**
   * Business items amount of orders created today in the owner's time zone
   * (legacy: subtotal; net-priced: merchant_items_subtotal; never the client service fee). Orders
   * only: rentals are not included. Excludes unpaid, cancelled, failed and
   * fully refunded orders.
   */
  salesToday: number;
  /** Count of the orders behind salesToday. */
  ordersToday: number;
  /**
   * Same as salesToday, over the last 7 calendar days including today in the
   * owner's time zone (the Orders screen "7 days" period).
   */
  salesLast7d: number;
  /** Count of the orders behind salesLast7d. */
  ordersLast7d: number;
  /**
   * Product view rows (item x viewer) whose last view is today in the owner's
   * time zone, across active inventory.
   */
  productViewsToday: number;
  /**
   * Product view rows whose last view is in the last 7 calendar days including
   * today, in the owner's time zone.
   */
  productViews7d: number;
  /** Shopper likes created today in the owner's time zone, on the business's active sale items. */
  itemLikesToday: number;
  /** Shopper likes created in the last 7 calendar days including today, on the business's active sale items. */
  itemLikesLast7d: number;
  /** Rental bookings starting today that still need a hand-over. */
  rentalHandoversToday: number;
  /** Rental bookings ending today that still need a return. */
  rentalReturnsToday: number;
  /** Top-viewed products with available stock <= 0. */
  topViewedOutOfStockCount: number;
  /** Merchant preference: engagement tips / push / digest (default true). */
  tipsRemindersEnabled: boolean;
  /** Approved reels ready for the public feed (excludes soft-deleted). */
  approvedReelCount: number;
  /** Any non-deleted reel for this business (any status). */
  reelCount: number;
  /** Sum of view_count on approved/ready reels. */
  reelViewCount: number;
  /** Sum of like_count on approved/ready reels. */
  reelLikeCount: number;
  /** Boost eligibility and the 15-day no-sales promotion suggestion. Null if it could not be loaded. */
  boostEligibility?: BoostEligibility | null;
  clientCount?: number;
  agentsVerified?: number;
  agentsUnverified?: number;
  businessesVerified?: number;
  businessesNotVerified?: number;
}

export interface ClientCityFrequencyDto {
  name: string;
  count: number;
}

export interface ClientCitiesDto {
  cities: ClientCityFrequencyDto[];
  totalClientsWithCity: number;
}

export type ActionPriority = 'critical' | 'high' | 'normal';

export interface ActionItemDto {
  id: string;
  kind: string;
  priority: ActionPriority;
  count: number;
  primaryId?: string;
  primaryLabel?: string;
}

export interface ActionsNeededDto {
  actions: ActionItemDto[];
  totalCount: number;
}

@Injectable()
export class DashboardService {
  constructor(
    private readonly hasuraUserService: HasuraUserService,
    private readonly hasuraSystemService: HasuraSystemService,
    private readonly permissionService: PermissionService,
    private readonly rbacService: RbacService,
    private readonly businessLocationTransferService: BusinessLocationTransferService,
    private readonly aiImageCleanupService: AiImageCleanupService,
    private readonly paymentRouting: PaymentRoutingService,
    private readonly stripeConnectService: StripeConnectService,
    private readonly ordersService: OrdersService
  ) {}

  async getAggregates(): Promise<DashboardAggregatesDto> {
    const user = await this.hasuraUserService.getUser();
    if (!isActivePersona(user, 'business') || !user.business?.id) {
      throw new HttpException(
        'Dashboard aggregates require a business user',
        HttpStatus.FORBIDDEN
      );
    }
    const businessId = user.business.id;
    const adminAggregatesPromise = this.canViewPlatformStats(user.id).then(
      (include) => (include ? this.getAdminAggregates() : null)
    );

    const [
      orders,
      pendingCashReconciliationCount,
      itemCount,
      rentalItemCount,
      locationCount,
      inventoryCount,
      pendingFailedDeliveriesCount,
      uniqueClientCount,
      productViewStats,
      itemLikes,
      topViewed,
      readiness,
      today,
      adminAggregates,
      declines,
      boostEligibility,
    ] = await Promise.all([
      this.getOrdersByStatus(businessId),
      this.getPendingCashReconciliationCount(businessId),
      this.getItemCount(businessId),
      this.getRentalItemCount(businessId),
      this.getLocationCount(businessId),
      this.getInventoryCount(businessId),
      this.getPendingFailedDeliveriesCount(businessId),
      this.getUniqueClientCount(businessId),
      this.getProductViewStats(businessId, user.timezone),
      this.getItemLikes(businessId, user.timezone),
      this.getTopViewedProducts(businessId),
      this.getStoreReadinessSignals(businessId),
      this.getTodayStats(businessId, user.timezone),
      adminAggregatesPromise,
      this.conditionDeclineStats(businessId),
      loadBoostEligibility(this.hasuraSystemService, this.paymentRouting, businessId, {
        includeDashboard: true,
      }).catch((error: unknown) => {
        // The rest of Home still loads; clients hide the boost card when eligibility is unknown.
        new Logger(DashboardService.name).warn(
          'Could not load boost eligibility: ' + (error instanceof Error ? error.message : String(error))
        );
        return null;
      }),
    ]);

    const result: DashboardAggregatesDto = {
      ordersTotal: orders.ordersTotal,
      ordersByStatus: orders.ordersByStatus,
      pendingCashReconciliationCount,
      itemCount,
      rentalItemCount,
      locationCount,
      inventoryCount,
      pendingFailedDeliveriesCount,
      uniqueClientCount,
      totalProductViews: productViewStats.totalProductViews,
      productViewsLast7d: productViewStats.productViewsLast7d,
      productViewsToday: productViewStats.productViewsToday,
      productViews7d: productViewStats.productViews7d,
      totalItemLikes: itemLikes.totalItemLikes,
      itemLikesToday: itemLikes.itemLikesToday,
      itemLikesLast7d: itemLikes.itemLikesLast7d,
      topViewedProducts: topViewed.products,
      ...readiness,
      ...today,
      topViewedOutOfStockCount: topViewed.topViewedOutOfStockCount,
    };
    if (adminAggregates) {
      result.clientCount = adminAggregates.clientCount;
      result.agentsVerified = adminAggregates.agentsVerified;
      result.agentsUnverified = adminAggregates.agentsUnverified;
      result.businessesVerified = adminAggregates.businessesVerified;
      result.businessesNotVerified = adminAggregates.businessesNotVerified;
    }
    result.conditionDeclines90d = declines.conditionDeclines90d;
    result.pickupsReached90d = declines.pickupsReached90d;
    result.boostEligibility = boostEligibility;
    return result;
  }

  /**
   * "Today" on Home: order sales and count (rentals excluded) plus rental
   * hand-overs and returns due, all bounded by the owner's calendar day.
   * Also the same sales and order count over the last 7 calendar days, in the
   * same Hasura request (two more aggregates on orders by business_id +
   * created_at, covered by idx on orders (business_id, created_at DESC)).
   */
  private async getTodayStats(
    businessId: string,
    timezone: string | null | undefined,
    now: Date = new Date()
  ): Promise<{
    salesToday: number;
    ordersToday: number;
    salesLast7d: number;
    ordersLast7d: number;
    rentalHandoversToday: number;
    rentalReturnsToday: number;
  }> {
    const { startIso, endIso, todayStartIso } = last7DaysWindow(timezone, now);
    const query = `
      query DashboardToday(
        $businessId: uuid!
        $start: timestamptz!
        $start7: timestamptz!
        $end: timestamptz!
        $nonSale: [order_status!]!
        $handover: [rental_booking_status_enum!]!
        $returns: [rental_booking_status_enum!]!
      ) {
        orders_today: orders_aggregate(
          where: {
            business_id: { _eq: $businessId }
            created_at: { _gte: $start, _lt: $end }
            current_status: { _nin: $nonSale }
            pricing_version: { _lt: 2 }
          }
        ) { aggregate { count sum { subtotal } } }
        orders_today_net: orders_aggregate(
          where: {
            business_id: { _eq: $businessId }
            created_at: { _gte: $start, _lt: $end }
            current_status: { _nin: $nonSale }
            pricing_version: { _gte: 2 }
          }
        ) { aggregate { count sum { merchant_items_subtotal } } }
        handovers_today: rental_bookings_aggregate(
          where: {
            business_id: { _eq: $businessId }
            start_at: { _gte: $start, _lt: $end }
            status: { _in: $handover }
          }
        ) { aggregate { count } }
        orders_7d: orders_aggregate(
          where: {
            business_id: { _eq: $businessId }
            created_at: { _gte: $start7, _lt: $end }
            current_status: { _nin: $nonSale }
            pricing_version: { _lt: 2 }
          }
        ) { aggregate { count sum { subtotal } } }
        orders_7d_net: orders_aggregate(
          where: {
            business_id: { _eq: $businessId }
            created_at: { _gte: $start7, _lt: $end }
            current_status: { _nin: $nonSale }
            pricing_version: { _gte: 2 }
          }
        ) { aggregate { count sum { merchant_items_subtotal } } }
        returns_today: rental_bookings_aggregate(
          where: {
            business_id: { _eq: $businessId }
            end_at: { _gte: $start, _lt: $end }
            status: { _in: $returns }
          }
        ) { aggregate { count } }
      }
    `;
    const res = await this.hasuraSystemService.executeQuery<any>(query, {
      businessId,
      start: todayStartIso,
      start7: startIso,
      end: endIso,
      nonSale: [...NON_SALE_ORDER_STATUSES],
      handover: [...HANDOVER_BOOKING_STATUSES],
      returns: [...RETURN_BOOKING_STATUSES],
    });
    return {
      salesToday:
        Math.round(
          (finiteAggregate(res?.orders_today?.aggregate?.sum?.subtotal) +
            finiteAggregate(
              res?.orders_today_net?.aggregate?.sum?.merchant_items_subtotal
            )) *
            100
        ) / 100,
      ordersToday:
        finiteAggregate(res?.orders_today?.aggregate?.count) +
        finiteAggregate(res?.orders_today_net?.aggregate?.count),
      salesLast7d:
        Math.round(
          (finiteAggregate(res?.orders_7d?.aggregate?.sum?.subtotal) +
            finiteAggregate(
              res?.orders_7d_net?.aggregate?.sum?.merchant_items_subtotal
            )) *
            100
        ) / 100,
      ordersLast7d:
        finiteAggregate(res?.orders_7d?.aggregate?.count) +
        finiteAggregate(res?.orders_7d_net?.aggregate?.count),
      rentalHandoversToday: finiteAggregate(
        res?.handovers_today?.aggregate?.count
      ),
      rentalReturnsToday: finiteAggregate(res?.returns_today?.aggregate?.count),
    };
  }

  /**
   * Rental pickup-decline stats for Home, hidden (null) unless
   * rentals_pickup_decline_enabled is on. The flag and both counts come back
   * in one Hasura request so this does not add a round trip after the others.
   */
  private async conditionDeclineStats(businessId: string): Promise<{
    conditionDeclines90d: number | null;
    pickupsReached90d: number | null;
  }> {
    const hidden = { conditionDeclines90d: null, pickupsReached90d: null };
    try {
      const result = await this.hasuraSystemService.executeQuery<{
        application_configurations: Array<{ boolean_value?: boolean | null }>;
        rental_condition_decline_counts_90d: Array<{ decline_count: number }>;
        rental_business_pickup_reach_90d: Array<{ pickups_reached: number }>;
      }>(
        `query BusinessDeclineStat($id: uuid!) {
          application_configurations(
            where: {
              config_key: { _eq: "rentals_pickup_decline_enabled" }
              status: { _eq: "active" }
            }
          ) { boolean_value }
          rental_condition_decline_counts_90d(
            where: { role: { _eq: "business" }, party_id: { _eq: $id } }
            limit: 1
          ) { decline_count }
          rental_business_pickup_reach_90d(where: { business_id: { _eq: $id } }, limit: 1) {
            pickups_reached
          }
        }`,
        { id: businessId }
      );
      const on = (result.application_configurations ?? []).some(
        (row) => row.boolean_value === true
      );
      if (!on) return hidden;
      return {
        conditionDeclines90d:
          result.rental_condition_decline_counts_90d?.[0]?.decline_count ?? 0,
        pickupsReached90d:
          result.rental_business_pickup_reach_90d?.[0]?.pickups_reached ?? 0,
      };
    } catch {
      return hidden;
    }
  }

  private async canViewPlatformStats(userId: string): Promise<boolean> {
    if (await this.permissionService.isBusinessAdmin(userId)) return true;
    return this.rbacService.hasAnyPermission(userId, [
      PlatformPermissions.DASHBOARD_PLATFORM_STATS,
      PlatformPermissions.MANAGE_AGENTS,
      PlatformPermissions.MANAGE_CLIENTS,
      PlatformPermissions.MANAGE_BUSINESSES,
    ]);
  }

  async getActionsNeeded(): Promise<ActionsNeededDto> {
    const user = await this.hasuraUserService.getUser();
    const persona = user.active_persona;
    if (persona === 'business' && user.business?.id) {
      return this.getBusinessActions(user.business.id);
    }
    if (persona === 'agent' && user.agent?.id) {
      return this.getAgentActions(user.id);
    }
    if (persona === 'client' && user.client?.id) {
      return this.getClientActions(user.client.id);
    }
    return { actions: [], totalCount: 0 };
  }

  private async getBusinessActions(businessId: string): Promise<ActionsNeededDto> {
    const [
      itemProposals,
      itemRejected,
      rentalProposals,
      rentalRejected,
      ordersPending,
      cashCount,
      failedCount,
      transferPending,
      cleanupPending,
    ] = await Promise.all([
      this.listItemsWithPendingSuggestions(businessId),
      this.listItemsByModeration(businessId, 'rejected'),
      this.listRentalsWithPendingSuggestions(businessId),
      this.listRentalsByModeration(businessId, 'rejected'),
      this.countOrdersByStatus(businessId, 'pending'),
      this.getPendingCashReconciliationCount(businessId),
      this.getPendingFailedDeliveriesCount(businessId),
      this.loadTransferPendingSafe(businessId),
      this.loadCleanupPendingSafe(),
    ]);
    const raw: Array<Omit<ActionItemDto, 'count'> & { count: number }> = [
      {
        id: 'item_rejected',
        kind: 'item_rejected',
        priority: 'critical',
        count: itemRejected.count,
        primaryId: itemRejected.firstId,
      },
      {
        id: 'rental_rejected',
        kind: 'rental_rejected',
        priority: 'critical',
        count: rentalRejected.count,
        primaryId: rentalRejected.firstId,
      },
      {
        id: 'item_proposal_pending',
        kind: 'item_proposal_pending',
        priority: 'high',
        count: itemProposals.count,
        primaryId: itemProposals.firstId,
      },
      {
        id: 'rental_proposal_pending',
        kind: 'rental_proposal_pending',
        priority: 'high',
        count: rentalProposals.count,
        primaryId: rentalProposals.firstId,
      },
      { id: 'orders_pending', kind: 'orders_pending', priority: 'high', count: ordersPending },
      { id: 'failed_deliveries', kind: 'failed_deliveries', priority: 'high', count: failedCount },
      { id: 'cash_reconciliation', kind: 'cash_reconciliation', priority: 'normal', count: cashCount },
      {
        id: 'location_transfer_pending',
        kind: 'location_transfer_pending',
        priority: 'high',
        count: transferPending.incoming.length,
        primaryId: transferPending.incoming[0]?.id,
        primaryLabel: transferPending.incoming[0]?.from_business?.name,
      },
      {
        id: 'ai_image_cleanup_ready',
        kind: 'ai_image_cleanup_ready',
        priority: 'normal',
        count: cleanupPending.count,
        primaryId: cleanupPending.firstJob?.id,
        primaryLabel:
          cleanupPending.firstJob?.item_variant?.name ??
          cleanupPending.firstJob?.item?.name,
      },
    ];
    return this.buildDto(raw);
  }

  private async loadTransferPendingSafe(businessId: string): Promise<{
    incoming: Array<{ id: string; from_business?: { name?: string } }>;
    outgoing: unknown[];
  }> {
    try {
      return await this.businessLocationTransferService.listPendingForBusiness(businessId);
    } catch {
      return { incoming: [], outgoing: [] };
    }
  }

  /** Count + newest job only; the full list is loaded by the screen that shows it. */
  private async loadCleanupPendingSafe(): Promise<
    Awaited<ReturnType<AiImageCleanupService['pendingSummary']>>
  > {
    try {
      return await this.aiImageCleanupService.pendingSummary();
    } catch {
      return { count: 0, firstJob: null };
    }
  }

  private async getAgentActions(userId: string): Promise<ActionsNeededDto> {
    const [openOrders, activeOrders, activation, pendingPlans] =
      await Promise.all([
        this.countAgentOpenOrders(),
        this.countAgentActiveOrders(userId),
        this.getAgentActivationAction(userId),
        this.listPendingPaymentPlans(userId),
      ]);
    const raw: Array<Omit<ActionItemDto, 'count'> & { count: number }> = [
      activation,
      ...pendingPlans,
      { id: 'open_deliveries', kind: 'open_deliveries', priority: 'high', count: openOrders },
      { id: 'active_orders', kind: 'active_orders', priority: 'normal', count: activeOrders },
    ];
    return this.buildDto(raw);
  }

  private async listPendingPaymentPlans(
    userId: string
  ): Promise<Array<Omit<ActionItemDto, 'count'> & { count: number }>> {
    try {
      const result = await this.hasuraSystemService.executeQuery(
        `
        query PendingPaymentPlans($userId: uuid!) {
          payment_schedule_assignments(where: {
            agent: { user_id: { _eq: $userId } }
            decision: { _in: [pending, deferred] }
            status: { _eq: pending_acceptance }
          }) {
            id
            schedule { name }
          }
        }
        `,
        { userId }
      );
      const rows = result.payment_schedule_assignments ?? [];
      return rows.map(
        (row: { id: string; schedule?: { name?: string } }) => ({
          id: `payment_plan_pending:${row.id}`,
          kind: 'payment_plan_pending',
          priority: 'high' as const,
          count: 1,
          primaryId: row.id,
          primaryLabel: row.schedule?.name ?? 'Payment plan',
        })
      );
    } catch {
      return [];
    }
  }

  private async getAgentActivationAction(
    userId: string
  ): Promise<Omit<ActionItemDto, 'count'> & { count: number }> {
    const rail = await this.paymentRouting.resolveRailForUser(userId);
    if (rail === 'stripe') {
      const ready = await this.stripeConnectService.isPayoutReady(userId);
      return {
        id: 'setup_payouts',
        kind: 'setup_payouts',
        priority: 'critical',
        count: ready ? 0 : 1,
      };
    }
    const idStatus = await this.getAgentIdDocumentStatus(userId);
    return {
      id: 'id_verification',
      kind: 'id_verification',
      priority: 'critical',
      count: idStatus.needsAction ? 1 : 0,
    };
  }

  private async getClientActions(clientId: string): Promise<ActionsNeededDto> {
    const [awaitingPayment, awaitingConfirmation, actionRequired] =
      await Promise.all([
        this.countClientOrdersByStatus(clientId, ['pending_payment']),
        this.countClientOrdersByStatus(clientId, ['pending']),
        this.countClientActiveDeliveries(clientId),
      ]);
    const raw: Array<Omit<ActionItemDto, 'count'> & { count: number }> = [
      {
        id: 'orders_pending_payment',
        kind: 'orders_pending_payment',
        priority: 'high',
        count: awaitingPayment,
      },
      {
        id: 'orders_awaiting_confirmation',
        kind: 'orders_awaiting_confirmation',
        priority: 'normal',
        count: awaitingConfirmation,
      },
      {
        id: 'active_delivery',
        kind: 'active_delivery',
        priority: 'normal',
        count: actionRequired,
      },
    ];
    return this.buildDto(raw);
  }

  private buildDto(
    raw: Array<Omit<ActionItemDto, 'count'> & { count: number }>
  ): ActionsNeededDto {
    const actions = raw
      .filter((a) => a.count > 0)
      .sort((a, b) => {
        const order = { critical: 0, high: 1, normal: 2 };
        return order[a.priority] - order[b.priority];
      });
    return { actions, totalCount: actions.reduce((s, a) => s + a.count, 0) };
  }

  private async listItemsWithPendingSuggestions(
    businessId: string
  ): Promise<{ count: number; firstId?: string }> {
    const q = `
      query ItemsWithPendingSuggestions($businessId: uuid!) {
        items(
          where: {
            business_id: { _eq: $businessId }
            status: { _eq: active }
            _or: [
              { moderation_status: { _eq: proposal_pending } }
              {
                moderation_status: { _eq: approved }
                ai_reviews: { suggestion_resolution: { _eq: "pending" } }
              }
            ]
          }
          order_by: { updated_at: desc }
          limit: 1
        ) { id }
        items_aggregate(
          where: {
            business_id: { _eq: $businessId }
            status: { _eq: active }
            _or: [
              { moderation_status: { _eq: proposal_pending } }
              {
                moderation_status: { _eq: approved }
                ai_reviews: { suggestion_resolution: { _eq: "pending" } }
              }
            ]
          }
        ) {
          aggregate { count }
        }
      }
    `;
    const r = await this.hasuraSystemService.executeQuery(q, { businessId });
    const count = r?.items_aggregate?.aggregate?.count ?? 0;
    const firstId = r?.items?.[0]?.id as string | undefined;
    return { count, firstId: count > 0 ? firstId : undefined };
  }

  private async listRentalsWithPendingSuggestions(
    businessId: string
  ): Promise<{ count: number; firstId?: string }> {
    const q = `
      query RentalsWithPendingSuggestions($businessId: uuid!) {
        rental_location_listings(
          where: {
            rental_item: { business_id: { _eq: $businessId }, deleted_at: { _is_null: true } }
            deleted_at: { _is_null: true }
            _or: [
              { moderation_status: { _eq: proposal_pending } }
              {
                moderation_status: { _eq: approved }
                ai_reviews: { suggestion_resolution: { _eq: "pending" } }
              }
            ]
          }
          order_by: { updated_at: desc }
          limit: 1
        ) { id }
        rental_location_listings_aggregate(
          where: {
            rental_item: { business_id: { _eq: $businessId }, deleted_at: { _is_null: true } }
            deleted_at: { _is_null: true }
            _or: [
              { moderation_status: { _eq: proposal_pending } }
              {
                moderation_status: { _eq: approved }
                ai_reviews: { suggestion_resolution: { _eq: "pending" } }
              }
            ]
          }
        ) { aggregate { count } }
      }
    `;
    const r = await this.hasuraSystemService.executeQuery(q, { businessId });
    const count = r?.rental_location_listings_aggregate?.aggregate?.count ?? 0;
    const firstId = r?.rental_location_listings?.[0]?.id as string | undefined;
    return { count, firstId: count > 0 ? firstId : undefined };
  }

  private async listItemsByModeration(
    businessId: string,
    status: string
  ): Promise<{ count: number; firstId?: string }> {
    const q = `
      query ItemsByModeration($businessId: uuid!, $status: item_moderation_status!) {
        items(
          where: {
            business_id: { _eq: $businessId }
            status: { _eq: active }
            moderation_status: { _eq: $status }
          }
          order_by: { updated_at: desc }
          limit: 1
        ) { id }
        items_aggregate(
          where: {
            business_id: { _eq: $businessId }
            status: { _eq: active }
            moderation_status: { _eq: $status }
          }
        ) {
          aggregate { count }
        }
      }
    `;
    const r = await this.hasuraSystemService.executeQuery(q, { businessId, status });
    const count = r?.items_aggregate?.aggregate?.count ?? 0;
    const firstId = r?.items?.[0]?.id as string | undefined;
    return { count, firstId: count > 0 ? firstId : undefined };
  }

  private async listRentalsByModeration(
    businessId: string,
    status: string
  ): Promise<{ count: number; firstId?: string }> {
    const q = `
      query RentalsByModeration($businessId: uuid!, $status: rental_listing_moderation_status!) {
        rental_location_listings(
          where: {
            rental_item: { business_id: { _eq: $businessId }, deleted_at: { _is_null: true } }
            deleted_at: { _is_null: true }
            moderation_status: { _eq: $status }
          }
          order_by: { updated_at: desc }
          limit: 1
        ) { id }
        rental_location_listings_aggregate(
          where: {
            rental_item: { business_id: { _eq: $businessId }, deleted_at: { _is_null: true } }
            deleted_at: { _is_null: true }
            moderation_status: { _eq: $status }
          }
        ) { aggregate { count } }
      }
    `;
    const r = await this.hasuraSystemService.executeQuery(q, { businessId, status });
    const count = r?.rental_location_listings_aggregate?.aggregate?.count ?? 0;
    const firstId = r?.rental_location_listings?.[0]?.id as string | undefined;
    return { count, firstId: count > 0 ? firstId : undefined };
  }

  private async countOrdersByStatus(businessId: string, status: string): Promise<number> {
    const q = `
      query OrdersByStatus($businessId: uuid!, $status: order_status!) {
        orders_aggregate(where: { business_id: { _eq: $businessId }, current_status: { _eq: $status } }) {
          aggregate { count }
        }
      }
    `;
    const r = await this.hasuraSystemService.executeQuery(q, { businessId, status });
    return r?.orders_aggregate?.aggregate?.count ?? 0;
  }

  /** Same list as GET /orders/open (Available Orders), not a separate status query. */
  private async countAgentOpenOrders(): Promise<number> {
    try {
      const result = await this.ordersService.getOpenOrders();
      return result.orders?.length ?? 0;
    } catch {
      return 0;
    }
  }

  private async countAgentActiveOrders(userId: string): Promise<number> {
    const q = `
      query AgentActiveOrders($userId: uuid!) {
        agents(where: { user_id: { _eq: $userId } }) {
          orders_aggregate(
            where: { current_status: { _in: ["confirmed","preparing","ready_for_pickup","assigned_to_agent","picked_up","in_transit","out_for_delivery"] } }
          ) { aggregate { count } }
        }
      }
    `;
    const r = await this.hasuraSystemService.executeQuery(q, { userId });
    return r?.agents?.[0]?.orders_aggregate?.aggregate?.count ?? 0;
  }

  private async getAgentIdDocumentStatus(
    userId: string
  ): Promise<{ needsAction: boolean; status: string }> {
    const q = `
      query AgentIdDoc($userId: uuid!, $names: [String!]!) {
        user_uploads(
          where: {
            user_id: { _eq: $userId }
            document_type: { name: { _in: $names } }
          }
          order_by: { created_at: desc }
        ) {
          id
          is_approved
          note
        }
      }
    `;
    const r = await this.hasuraSystemService.executeQuery(q, {
      userId,
      names: ID_DOCUMENT_TYPE_NAMES,
    });
    const uploads =
      (r?.user_uploads as
        | { id: string; is_approved: boolean; note?: string | null }[]
        | undefined) ?? [];
    if (!uploads.length) {
      return { needsAction: true, status: 'missing' };
    }
    if (uploads.some((u) => u.is_approved)) {
      return { needsAction: false, status: 'approved' };
    }
    const latest = uploads[0];
    if (parseIdRejectionReason(latest?.note)) {
      return { needsAction: true, status: 'rejected' };
    }
    return { needsAction: false, status: 'pending' };
  }

  private async countClientOrdersByStatus(clientId: string, statuses: string[]): Promise<number> {
    const q = `
      query ClientPendingOrders($clientId: uuid!, $statuses: [order_status!]!) {
        orders_aggregate(
          where: { client_id: { _eq: $clientId }, current_status: { _in: $statuses } }
        ) { aggregate { count } }
      }
    `;
    const r = await this.hasuraSystemService.executeQuery(q, { clientId, statuses });
    return r?.orders_aggregate?.aggregate?.count ?? 0;
  }

  private async countClientActiveDeliveries(clientId: string): Promise<number> {
    const activeStatuses = ['picked_up', 'in_transit', 'out_for_delivery'];
    const q = `
      query ClientActiveDeliveries($clientId: uuid!, $statuses: [order_status!]!) {
        orders_aggregate(
          where: {
            client_id: { _eq: $clientId }
            current_status: { _in: $statuses }
            assigned_agent_id: { _is_null: false }
          }
        ) { aggregate { count } }
      }
    `;
    const r = await this.hasuraSystemService.executeQuery(q, { clientId, statuses: activeStatuses });
    return r?.orders_aggregate?.aggregate?.count ?? 0;
  }

  async getClientCities(): Promise<ClientCitiesDto> {
    const businessId = await this.requireBusinessId();
    const clients = await this.fetchAllBusinessClientsForCities(businessId);
    const clientCity = this.resolvePrimaryCityPerClient(clients);
    return this.toCityFrequencies(clientCity);
  }

  private async requireBusinessId(): Promise<string> {
    const user = await this.hasuraUserService.getUser();
    if (!isActivePersona(user, 'business') || !user.business?.id) {
      throw new HttpException(
        'Client cities require a business user',
        HttpStatus.FORBIDDEN
      );
    }
    return user.business.id;
  }

  private static readonly CLIENT_PAGE_SIZE = 500;

  /**
   * Known order_status enum values excluding cancelled.
   * Add new Hasura enum values here when they ship.
   */
  private static readonly DASHBOARD_ORDER_STATUSES = [
    'pending_payment',
    'pending',
    'confirmed',
    'preparing',
    'ready_for_pickup',
    'assigned_to_agent',
    'picked_up',
    'in_transit',
    'out_for_delivery',
    'delivered',
    'complete',
    'failed',
    'refunded',
    'refund_requested',
    'refund_approved_full',
    'refund_approved_partial',
    'refund_approved_replace',
    'refund_rejected',
    'refund_processing',
    'refund_failed',
    'awaiting_shipment',
    'shipped',
    'in_delivery',
  ] as const;

  private async getOrdersByStatus(businessId: string): Promise<{
    ordersByStatus: Record<string, number>;
    ordersTotal: number;
  }> {
    const statusAliases = DashboardService.DASHBOARD_ORDER_STATUSES.map(
      (status) => `
        ${status}: orders_aggregate(
          where: {
            business_id: { _eq: $businessId }
            current_status: { _eq: ${status} }
          }
        ) { aggregate { count } }`
    ).join('\n');
    const query = `
      query DashboardOrdersByStatus($businessId: uuid!) {
        ${statusAliases}
        total: orders_aggregate(
          where: {
            business_id: { _eq: $businessId }
            current_status: { _neq: cancelled }
          }
        ) { aggregate { count } }
      }
    `;
    const result = await this.hasuraSystemService.executeQuery<
      Record<string, { aggregate?: { count?: number | null } | null } | null>
    >(query, { businessId });
    const ordersByStatus: Record<string, number> = {};
    for (const status of DashboardService.DASHBOARD_ORDER_STATUSES) {
      const count = Number(result?.[status]?.aggregate?.count ?? 0);
      if (count > 0) {
        ordersByStatus[status] = count;
      }
    }
    return {
      ordersByStatus,
      ordersTotal: Number(result?.total?.aggregate?.count ?? 0),
    };
  }

  private async getPendingCashReconciliationCount(
    businessId: string
  ): Promise<number> {
    const query = `
      query DashboardPendingCashReconciliation($businessId: uuid!) {
        orders_aggregate(
          where: {
            business_id: { _eq: $businessId }
            reconciliation_status: { _eq: pending_manual_reconciliation }
          }
        ) {
          aggregate {
            count
          }
        }
      }
    `;
    const result = await this.hasuraSystemService.executeQuery(query, {
      businessId,
    });
    return result?.orders_aggregate?.aggregate?.count ?? 0;
  }

  private async getItemCount(businessId: string): Promise<number> {
    const query = `
      query DashboardItemCount($businessId: uuid!) {
        items_aggregate(where: { business_id: { _eq: $businessId } }) {
          aggregate { count }
        }
      }
    `;
    const result = await this.hasuraSystemService.executeQuery(query, {
      businessId,
    });
    return result?.items_aggregate?.aggregate?.count ?? 0;
  }

  private async getRentalItemCount(businessId: string): Promise<number> {
    const query = `
      query DashboardRentalItemCount($businessId: uuid!) {
        rental_items_aggregate(where: { business_id: { _eq: $businessId } }) {
          aggregate { count }
        }
      }
    `;
    const result = await this.hasuraSystemService.executeQuery(query, {
      businessId,
    });
    return result?.rental_items_aggregate?.aggregate?.count ?? 0;
  }

  private async getLocationCount(businessId: string): Promise<number> {
    const query = `
      query DashboardLocationCount($businessId: uuid!) {
        business_locations_aggregate(where: { business_id: { _eq: $businessId } }) {
          aggregate { count }
        }
      }
    `;
    const result = await this.hasuraSystemService.executeQuery(query, {
      businessId,
    });
    return result?.business_locations_aggregate?.aggregate?.count ?? 0;
  }

  private async getInventoryCount(businessId: string): Promise<number> {
    const query = `
      query DashboardInventoryCount($businessId: uuid!) {
        business_inventory_aggregate(
          where: { business_location: { business_id: { _eq: $businessId } } }
        ) {
          aggregate { count }
        }
      }
    `;
    const result = await this.hasuraSystemService.executeQuery(query, {
      businessId,
    });
    return result?.business_inventory_aggregate?.aggregate?.count ?? 0;
  }

  private async getPendingFailedDeliveriesCount(
    businessId: string
  ): Promise<number> {
    const query = `
      query DashboardPendingFailed($businessId: uuid!) {
        failed_deliveries_aggregate(
          where: {
            order: { business_id: { _eq: $businessId } }
            status: { _eq: "pending" }
          }
        ) {
          aggregate { count }
        }
      }
    `;
    const result = await this.hasuraSystemService.executeQuery(query, {
      businessId,
    });
    return result?.failed_deliveries_aggregate?.aggregate?.count ?? 0;
  }

  private async getUniqueClientCount(businessId: string): Promise<number> {
    const query = `
      query DashboardUniqueClientCount($businessId: uuid!) {
        clients_aggregate(
          where: {
            _or: [
              { orders: { business_id: { _eq: $businessId } } }
              { rental_bookings: { business_id: { _eq: $businessId } } }
            ]
          }
        ) {
          aggregate { count }
        }
      }
    `;
    const result = await this.hasuraSystemService.executeQuery(query, {
      businessId,
    });
    return result?.clients_aggregate?.aggregate?.count ?? 0;
  }

  private async getProductViewStats(
    businessId: string,
    timezone?: string | null,
    now: Date = new Date()
  ): Promise<{
    totalProductViews: number;
    productViewsLast7d: number;
    productViewsToday: number;
    productViews7d: number;
  }> {
    const since7 = new Date(
      now.getTime() - 7 * 24 * 60 * 60 * 1000
    ).toISOString();
    const week = last7DaysWindow(timezone, now);
    const query = `
      query DashboardProductViewStats(
        $businessId: uuid!
        $since7: timestamptz!
        $todayStart: timestamptz!
        $weekStart: timestamptz!
        $end: timestamptz!
      ) {
        total: item_view_events_aggregate(
          where: {
            business_inventory: {
              is_active: { _eq: true }
              business_location: { business_id: { _eq: $businessId } }
            }
          }
        ) {
          aggregate { count }
        }
        last7d: item_view_events_aggregate(
          where: {
            last_viewed_at: { _gte: $since7 }
            business_inventory: {
              is_active: { _eq: true }
              business_location: { business_id: { _eq: $businessId } }
            }
          }
        ) {
          aggregate { count }
        }
        today: item_view_events_aggregate(
          where: {
            last_viewed_at: { _gte: $todayStart, _lt: $end }
            business_inventory: {
              is_active: { _eq: true }
              business_location: { business_id: { _eq: $businessId } }
            }
          }
        ) {
          aggregate { count }
        }
        calendar7d: item_view_events_aggregate(
          where: {
            last_viewed_at: { _gte: $weekStart, _lt: $end }
            business_inventory: {
              is_active: { _eq: true }
              business_location: { business_id: { _eq: $businessId } }
            }
          }
        ) {
          aggregate { count }
        }
      }
    `;
    const result = await this.hasuraSystemService.executeQuery(query, {
      businessId,
      since7,
      todayStart: week.todayStartIso,
      weekStart: week.startIso,
      end: week.endIso,
    });
    return {
      totalProductViews: Number(result?.total?.aggregate?.count ?? 0),
      productViewsLast7d: Number(result?.last7d?.aggregate?.count ?? 0),
      productViewsToday: Number(result?.today?.aggregate?.count ?? 0),
      productViews7d: Number(result?.calendar7d?.aggregate?.count ?? 0),
    };
  }

  /**
   * Shopper likes on the business's active sale items: all time, today, and the
   * last 7 calendar days including today (owner's time zone), in one Hasura
   * request. All time sums the trigger-cached items.likes_count by business_id
   * (idx_items_business_id). The windowed counts read user_item_likes through
   * the item's business_id and created_at, backed by
   * idx_user_item_likes_item_created (item_id, created_at).
   */
  private async getItemLikes(
    businessId: string,
    timezone: string | null | undefined,
    now: Date = new Date()
  ): Promise<{
    totalItemLikes: number;
    itemLikesToday: number;
    itemLikesLast7d: number;
  }> {
    const week = last7DaysWindow(timezone, now);
    const query = `
      query DashboardItemLikes(
        $businessId: uuid!
        $todayStart: timestamptz!
        $weekStart: timestamptz!
        $end: timestamptz!
      ) {
        items_aggregate(
          where: {
            business_id: { _eq: $businessId }
            status: { _eq: active }
          }
        ) {
          aggregate {
            sum {
              likes_count
            }
          }
        }
        likes_today: user_item_likes_aggregate(
          where: {
            created_at: { _gte: $todayStart, _lt: $end }
            item: { business_id: { _eq: $businessId }, status: { _eq: active } }
          }
        ) {
          aggregate { count }
        }
        likes_7d: user_item_likes_aggregate(
          where: {
            created_at: { _gte: $weekStart, _lt: $end }
            item: { business_id: { _eq: $businessId }, status: { _eq: active } }
          }
        ) {
          aggregate { count }
        }
      }
    `;
    try {
      const result = await this.hasuraSystemService.executeQuery(query, {
        businessId,
        todayStart: week.todayStartIso,
        weekStart: week.startIso,
        end: week.endIso,
      });
      return {
        totalItemLikes: Number(
          result?.items_aggregate?.aggregate?.sum?.likes_count ?? 0
        ),
        itemLikesToday: finiteAggregate(
          result?.likes_today?.aggregate?.count
        ),
        itemLikesLast7d: finiteAggregate(result?.likes_7d?.aggregate?.count),
      };
    } catch (error) {
      new Logger(DashboardService.name).warn(
        'Could not load item likes: ' +
          (error instanceof Error ? error.message : String(error))
      );
      return { totalItemLikes: 0, itemLikesToday: 0, itemLikesLast7d: 0 };
    }
  }

  /** Candidate inventory rows by per-location views (before multi-location expand). */
  private static readonly TOP_VIEWED_FETCH_LIMIT = 40;

  private async getTopViewedProducts(
    businessId: string,
    limit = 5
  ): Promise<{
    products: TopViewedProductDto[];
    topViewedOutOfStockCount: number;
  }> {
    const candidateRows = await this.fetchTopViewedCandidateRows(businessId);
    const itemIds = [
      ...new Set(
        candidateRows
          .map((row) => row.item?.id ?? row.item_id)
          .filter((id): id is string => Boolean(id))
      ),
    ];
    const rows =
      itemIds.length === 0
        ? []
        : await this.fetchInventoryRowsForItems(businessId, itemIds);
    const merged = this.mergeTopViewedByItem(rows)
      .sort((a, b) => b.product.viewsCount - a.product.viewsCount)
      .slice(0, limit);
    const products = merged.map((m) => m.product);
    const topViewedOutOfStockCount = merged.filter(
      (m) => m.product.viewsCount > 0 && m.availableQty <= 0
    ).length;
    return { products, topViewedOutOfStockCount };
  }

  private mergeTopViewedByItem(
    rows: InventoryViewRow[]
  ): Array<{ product: TopViewedProductDto; availableQty: number }> {
    const byItem = new Map<
      string,
      { product: TopViewedProductDto; availableQty: number }
    >();
    for (const row of rows) {
      const product = this.toTopViewedProduct(row);
      if (!product.itemId || product.viewsCount <= 0) continue;
      const qty = sellableUnits(row);
      const existing = byItem.get(product.itemId);
      if (!existing) {
        byItem.set(product.itemId, { product, availableQty: qty });
        continue;
      }
      existing.product.viewsCount += product.viewsCount;
      existing.availableQty += qty;
    }
    return Array.from(byItem.values());
  }

  private async fetchTopViewedCandidateRows(
    businessId: string
  ): Promise<InventoryViewRow[]> {
    const query = `
      query DashboardTopViewedCandidates($businessId: uuid!, $limit: Int!) {
        business_inventory(
          where: {
            is_active: { _eq: true }
            item_variant_id: { _is_null: true }
            business_location: { business_id: { _eq: $businessId } }
          }
          order_by: { item_view_events_aggregate: { count: desc } }
          limit: $limit
        ) {
          id
          item_id
          item { id }
        }
      }
    `;
    const result = await this.hasuraSystemService.executeQuery<{
      business_inventory: InventoryViewRow[];
    }>(query, {
      businessId,
      limit: DashboardService.TOP_VIEWED_FETCH_LIMIT,
    });
    return result?.business_inventory ?? [];
  }

  private async fetchInventoryRowsForItems(
    businessId: string,
    itemIds: string[]
  ): Promise<InventoryViewRow[]> {
    const query = `
      query DashboardTopViewedProducts($businessId: uuid!, $itemIds: [uuid!]!) {
        business_inventory(
          where: {
            is_active: { _eq: true }
            item_variant_id: { _is_null: true }
            item_id: { _in: $itemIds }
            business_location: { business_id: { _eq: $businessId } }
          }
        ) {
          id
          item_id
          computed_available_quantity
          item {
            id
            name
            item_images(limit: 1, order_by: { display_order: asc }) {
              display_url
              image_url
            }
          }
          item_view_events_aggregate {
            aggregate { count }
          }
          sibling_inventory_aggregate(
            where: {
              item_variant_id: { _is_null: false }
              is_active: { _eq: true }
            }
          ) {
            aggregate {
              sum { quantity reserved_quantity }
            }
          }
        }
      }
    `;
    const result = await this.hasuraSystemService.executeQuery<{
      business_inventory: InventoryViewRow[];
    }>(query, { businessId, itemIds });
    return result?.business_inventory ?? [];
  }

  private toTopViewedProduct(row: InventoryViewRow): TopViewedProductDto {
    const img = row.item?.item_images?.[0];
    return {
      inventoryItemId: row.id,
      itemId: row.item?.id ?? row.item_id ?? '',
      itemName: row.item?.name?.trim() || 'Unknown',
      imageUrl: img?.display_url ?? img?.image_url ?? null,
      viewsCount: Number(row.item_view_events_aggregate?.aggregate?.count ?? 0),
    };
  }

  private async getStoreReadinessSignals(businessId: string): Promise<{
    approvedItemCount: number;
    approvedRentalCount: number;
    hasLogo: boolean;
    hasOperatingHours: boolean;
    lastCatalogItemAt: string | null;
    itemsNeedingAiCleanupCount: number;
    pendingItemCount: number;
    rejectedItemCount: number;
    pendingRentalCount: number;
    rejectedRentalCount: number;
    rejectedItemId: string | null;
    tipsRemindersEnabled: boolean;
    approvedReelCount: number;
    reelCount: number;
    reelViewCount: number;
    reelLikeCount: number;
  }> {
    const [catalog, locations, cleanupCount, tipsRemindersEnabled, reelCounts] =
      await Promise.all([
        this.getCatalogModerationCounts(businessId),
        this.getActiveLocationProfileSignals(businessId),
        this.countItemsNeedingAiCleanup(businessId),
        this.getTipsRemindersEnabled(businessId),
        this.getReelCounts(businessId),
      ]);
    return {
      ...catalog,
      hasLogo: locations.hasLogo,
      hasOperatingHours: locations.hasOperatingHours,
      lastCatalogItemAt: catalog.lastCatalogItemAt,
      itemsNeedingAiCleanupCount: cleanupCount,
      tipsRemindersEnabled,
      approvedReelCount: reelCounts.approvedReelCount,
      reelCount: reelCounts.reelCount,
      reelViewCount: reelCounts.reelViewCount,
      reelLikeCount: reelCounts.reelLikeCount,
    };
  }

  private async getReelCounts(businessId: string): Promise<{
    approvedReelCount: number;
    reelCount: number;
    reelViewCount: number;
    reelLikeCount: number;
  }> {
    try {
      const res = await this.hasuraSystemService.executeQuery<{
        all_reels: { aggregate: { count: number } };
        approved_reels: {
          aggregate: {
            count: number;
            sum: { view_count: number | null; like_count: number | null };
          };
        };
      }>(
        `query($businessId:uuid!){
          all_reels: reels_aggregate(where:{
            business_id:{_eq:$businessId}
            deleted_at:{_is_null:true}
          }){aggregate{count}}
          approved_reels: reels_aggregate(where:{
            business_id:{_eq:$businessId}
            deleted_at:{_is_null:true}
            moderation_status:{_eq:approved}
            processing_status:{_eq:ready}
          }){aggregate{count sum{view_count like_count}}}
        }`,
        { businessId }
      );
      return {
        reelCount: Number(res?.all_reels?.aggregate?.count ?? 0),
        approvedReelCount: Number(res?.approved_reels?.aggregate?.count ?? 0),
        reelViewCount: Number(
          res?.approved_reels?.aggregate?.sum?.view_count ?? 0
        ),
        reelLikeCount: Number(
          res?.approved_reels?.aggregate?.sum?.like_count ?? 0
        ),
      };
    } catch (error: any) {
      return {
        reelCount: 0,
        approvedReelCount: 0,
        reelViewCount: 0,
        reelLikeCount: 0,
      };
    }
  }

  private async getTipsRemindersEnabled(businessId: string): Promise<boolean> {
    try {
      const query = `
        query BusinessTipsReminders($businessId: uuid!) {
          businesses_by_pk(id: $businessId) { tips_reminders_enabled }
        }
      `;
      const res = await this.hasuraSystemService.executeQuery<{
        businesses_by_pk: { tips_reminders_enabled?: boolean | null } | null;
      }>(query, { businessId });
      return res?.businesses_by_pk?.tips_reminders_enabled !== false;
    } catch (error: any) {
      // Prefer default-on when the column is unavailable (local DB / lagging migrate).
      return true;
    }
  }

  private async getCatalogModerationCounts(businessId: string): Promise<{
    approvedItemCount: number;
    approvedRentalCount: number;
    pendingItemCount: number;
    rejectedItemCount: number;
    pendingRentalCount: number;
    rejectedRentalCount: number;
    rejectedItemId: string | null;
    lastCatalogItemAt: string | null;
  }> {
    // Match GET_ITEMS / listItemsByModeration (status=active) and the
    // rentals studio (listing + parent rental_item not soft-deleted), so
    // Home "needs attention" counts only listings the merchant can still fix.
    const query = `
      query DashboardCatalogReadiness($businessId: uuid!) {
        approved: items_aggregate(
          where: {
            business_id: { _eq: $businessId }
            is_active: { _eq: true }
            moderation_status: { _eq: approved }
          }
        ) { aggregate { count } }
        pending: items_aggregate(
          where: {
            business_id: { _eq: $businessId }
            status: { _eq: active }
            moderation_status: { _in: [pending, ai_reviewing, proposal_pending] }
          }
        ) { aggregate { count } }
        rejected: items_aggregate(
          where: {
            business_id: { _eq: $businessId }
            status: { _eq: active }
            moderation_status: { _eq: rejected }
          }
        ) { aggregate { count } }
        rejected_first: items(
          where: {
            business_id: { _eq: $businessId }
            status: { _eq: active }
            moderation_status: { _eq: rejected }
          }
          order_by: { updated_at: desc }
          limit: 1
        ) { id }
        approved_rentals: rental_location_listings_aggregate(
          where: {
            is_active: { _eq: true }
            deleted_at: { _is_null: true }
            moderation_status: { _eq: approved }
            business_location: { business_id: { _eq: $businessId }, is_active: { _eq: true } }
            rental_item: { is_active: { _eq: true }, deleted_at: { _is_null: true } }
          }
        ) { aggregate { count } }
        pending_rentals: rental_location_listings_aggregate(
          where: {
            is_active: { _eq: true }
            deleted_at: { _is_null: true }
            moderation_status: { _in: [pending, ai_reviewing, proposal_pending] }
            business_location: { business_id: { _eq: $businessId } }
            rental_item: { deleted_at: { _is_null: true } }
          }
        ) { aggregate { count } }
        rejected_rentals: rental_location_listings_aggregate(
          where: {
            deleted_at: { _is_null: true }
            moderation_status: { _eq: rejected }
            business_location: { business_id: { _eq: $businessId } }
            rental_item: { deleted_at: { _is_null: true } }
          }
        ) { aggregate { count } }
        latest_item: items(
          where: { business_id: { _eq: $businessId } }
          order_by: { created_at: desc }
          limit: 1
        ) { created_at }
        latest_rental: rental_items(
          where: { business_id: { _eq: $businessId }, deleted_at: { _is_null: true } }
          order_by: { created_at: desc }
          limit: 1
        ) { created_at }
      }
    `;
    const res = await this.hasuraSystemService.executeQuery(query, {
      businessId,
    });
    return this.mapCatalogModerationCounts(res);
  }

  private mapCatalogModerationCounts(res: any): {
    approvedItemCount: number;
    approvedRentalCount: number;
    pendingItemCount: number;
    rejectedItemCount: number;
    pendingRentalCount: number;
    rejectedRentalCount: number;
    rejectedItemId: string | null;
    lastCatalogItemAt: string | null;
  } {
    const itemAt = res?.latest_item?.[0]?.created_at as string | undefined;
    const rentalAt = res?.latest_rental?.[0]?.created_at as string | undefined;
    let lastCatalogItemAt: string | null = null;
    if (itemAt && rentalAt) {
      lastCatalogItemAt = itemAt > rentalAt ? itemAt : rentalAt;
    } else {
      lastCatalogItemAt = itemAt ?? rentalAt ?? null;
    }
    return {
      approvedItemCount: Number(res?.approved?.aggregate?.count ?? 0),
      approvedRentalCount: Number(res?.approved_rentals?.aggregate?.count ?? 0),
      pendingItemCount:
        Number(res?.pending?.aggregate?.count ?? 0) +
        Number(res?.pending_rentals?.aggregate?.count ?? 0),
      rejectedItemCount:
        Number(res?.rejected?.aggregate?.count ?? 0) +
        Number(res?.rejected_rentals?.aggregate?.count ?? 0),
      pendingRentalCount: Number(res?.pending_rentals?.aggregate?.count ?? 0),
      rejectedRentalCount: Number(res?.rejected_rentals?.aggregate?.count ?? 0),
      // Only when exactly one sale item is declined, so "Fix" can open it.
      rejectedItemId:
        Number(res?.rejected?.aggregate?.count ?? 0) === 1
          ? (res?.rejected_first?.[0]?.id ?? null)
          : null,
      lastCatalogItemAt,
    };
  }

  private async getActiveLocationProfileSignals(businessId: string): Promise<{
    hasLogo: boolean;
    hasOperatingHours: boolean;
  }> {
    const query = `
      query DashboardLocationProfile($businessId: uuid!) {
        business_locations(
          where: { business_id: { _eq: $businessId }, is_active: { _eq: true } }
        ) {
          logo_url
          operating_hours
        }
      }
    `;
    const res = await this.hasuraSystemService.executeQuery<{
      business_locations: Array<{
        logo_url?: string | null;
        operating_hours?: unknown;
      }>;
    }>(query, { businessId });
    const locs = res?.business_locations ?? [];
    const hasLogo = locs.some((l) => Boolean(l.logo_url?.trim()));
    const hasOperatingHours = locs.some(
      (l) => !isDefaultOperatingHours(l.operating_hours)
    );
    return { hasLogo, hasOperatingHours };
  }

  private async countItemsNeedingAiCleanup(businessId: string): Promise<number> {
    const query = `
      query DashboardItemsNeedingAiCleanup($businessId: uuid!) {
        items_aggregate(
          where: {
            business_id: { _eq: $businessId }
            is_active: { _eq: true }
            item_images: { is_ai_cleaned: { _eq: false } }
          }
        ) { aggregate { count } }
      }
    `;
    const res = await this.hasuraSystemService.executeQuery(query, {
      businessId,
    });
    return Number(res?.items_aggregate?.aggregate?.count ?? 0);
  }

  private async getAdminAggregates(): Promise<{
    clientCount: number;
    agentsVerified: number;
    agentsUnverified: number;
    businessesVerified: number;
    businessesNotVerified: number;
  } | null> {
    const query = `
      query DashboardAdminAggregates {
        clients_aggregate { aggregate { count } }
        agents_verified: agents_aggregate(where: { is_verified: { _eq: true } }) {
          aggregate { count }
        }
        agents_unverified: agents_aggregate(where: { is_verified: { _eq: false } }) {
          aggregate { count }
        }
        businesses_verified: businesses_aggregate(where: { is_verified: { _eq: true } }) {
          aggregate { count }
        }
        businesses_not_verified: businesses_aggregate(where: { is_verified: { _eq: false } }) {
          aggregate { count }
        }
      }
    `;
    const result = await this.hasuraSystemService.executeQuery(query, {});
    return {
      clientCount: result?.clients_aggregate?.aggregate?.count ?? 0,
      agentsVerified: result?.agents_verified?.aggregate?.count ?? 0,
      agentsUnverified: result?.agents_unverified?.aggregate?.count ?? 0,
      businessesVerified: result?.businesses_verified?.aggregate?.count ?? 0,
      businessesNotVerified:
        result?.businesses_not_verified?.aggregate?.count ?? 0,
    };
  }

  private async fetchAllBusinessClientsForCities(businessId: string): Promise<
    BusinessClientCityRow[]
  > {
    const clients: BusinessClientCityRow[] = [];
    let offset = 0;
    for (;;) {
      const page = await this.fetchBusinessClientsCityPage(businessId, offset);
      clients.push(...page);
      if (page.length < DashboardService.CLIENT_PAGE_SIZE) break;
      offset += DashboardService.CLIENT_PAGE_SIZE;
    }
    return clients;
  }

  private async fetchBusinessClientsCityPage(
    businessId: string,
    offset: number
  ): Promise<BusinessClientCityRow[]> {
    const query = `
      query DashboardClientCitiesPage(
        $businessId: uuid!
        $limit: Int!
        $offset: Int!
      ) {
        clients(
          where: {
            _or: [
              { orders: { business_id: { _eq: $businessId } } }
              { rental_bookings: { business_id: { _eq: $businessId } } }
            ]
          }
          order_by: { id: asc }
          limit: $limit
          offset: $offset
        ) {
          id
          client_addresses(where: { address: { status: { _eq: active } } }) {
            address { city is_primary }
          }
          orders(
            where: { business_id: { _eq: $businessId } }
            order_by: { created_at: desc }
            limit: 25
          ) {
            delivery_address { city }
          }
        }
      }
    `;
    const result = await this.hasuraSystemService.executeQuery<{
      clients: BusinessClientCityRow[];
    }>(query, {
      businessId,
      limit: DashboardService.CLIENT_PAGE_SIZE,
      offset,
    });
    return result?.clients ?? [];
  }

  private resolvePrimaryCityPerClient(
    clients: BusinessClientCityRow[]
  ): Map<string, string> {
    const result = new Map<string, string>();
    for (const client of clients) {
      const city =
        this.topDeliveryCity(client.orders) ??
        this.profileCityForClient(client);
      if (city) result.set(client.id, city);
    }
    return result;
  }

  private topDeliveryCity(
    orders: { delivery_address?: { city?: string | null } | null }[]
  ): string | undefined {
    const votes = new Map<string, number>();
    for (const order of orders ?? []) {
      const city = this.normalizeCity(order.delivery_address?.city);
      if (!city) continue;
      votes.set(city, (votes.get(city) ?? 0) + 1);
    }
    return this.topVotedCity(votes);
  }

  private profileCityForClient(client: BusinessClientCityRow): string | null {
    const primary = client.client_addresses.find(
      (a) => a.address?.is_primary && this.normalizeCity(a.address?.city)
    );
    const any = client.client_addresses.find((a) =>
      this.normalizeCity(a.address?.city)
    );
    return this.normalizeCity(primary?.address?.city ?? any?.address?.city);
  }

  private topVotedCity(votes?: Map<string, number>): string | undefined {
    if (!votes?.size) return undefined;
    let best: string | undefined;
    let bestCount = -1;
    for (const [city, count] of votes) {
      if (count > bestCount) {
        best = city;
        bestCount = count;
      }
    }
    return best;
  }

  private normalizeCity(city?: string | null): string | null {
    const trimmed = city?.trim();
    if (!trimmed) return null;
    return trimmed.replace(/\s+/g, ' ');
  }

  private toCityFrequencies(
    clientCity: Map<string, string>
  ): ClientCitiesDto {
    const counts = new Map<string, number>();
    const display = new Map<string, string>();
    for (const city of clientCity.values()) {
      const key = city.toLowerCase();
      counts.set(key, (counts.get(key) ?? 0) + 1);
      if (!display.has(key)) display.set(key, city);
    }
    const cities = [...counts.entries()]
      .map(([key, count]) => ({ name: display.get(key) ?? key, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
    return { cities, totalClientsWithCity: clientCity.size };
  }
}

interface BusinessClientCityRow {
  id: string;
  client_addresses: {
    address?: { city?: string | null; is_primary?: boolean | null } | null;
  }[];
  orders: { delivery_address?: { city?: string | null } | null }[];
}

function sellableUnits(row: InventoryViewRow): number {
  const parent = Number(row.computed_available_quantity ?? 0);
  const sum = row.sibling_inventory_aggregate?.aggregate?.sum;
  const packs = Number(sum?.quantity ?? 0) - Number(sum?.reserved_quantity ?? 0);
  return parent + Math.max(0, packs);
}

interface InventoryViewRow {
  id: string;
  item_id?: string | null;
  computed_available_quantity?: number | null;
  sibling_inventory_aggregate?: {
    aggregate?: {
      sum?: { quantity?: number | null; reserved_quantity?: number | null } | null;
    } | null;
  } | null;
  item?: {
    id?: string | null;
    name?: string | null;
    item_images?: Array<{
      display_url?: string | null;
      image_url?: string | null;
    }> | null;
  } | null;
  item_view_events_aggregate?: {
    aggregate?: { count?: number | null } | null;
  } | null;
}

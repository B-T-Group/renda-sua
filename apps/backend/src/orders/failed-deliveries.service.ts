import { HttpException, HttpStatus, Injectable, Logger, Optional } from '@nestjs/common';
import { AccountsService } from '../accounts/accounts.service';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { HasuraUserService } from '../hasura/hasura-user.service';
import {
  itemSubtotalAfterDiscounts,
  normalizeFeeCountryCode,
  percentFee,
  resolveFeePercent,
} from './fee-percent.util';
import { OrdersService } from './orders.service';
import {
  AGENT_FAULT_COMPENSATION_SHORT_MARKER,
  forfeitAgentOrderHold,
  AGENT_HOLD_RELEASE_FAILED_MARKER,
  releaseAgentOrderHold,
} from './agent-hold-release.util';
import { reportMoneyAnomaly } from '../common/utils/money-alert.util';
import { isActivePersona } from '../users/persona.util';
import type { AuthorizedBusinessActor } from './authorized-business-actor';
import { StripeRefundService } from '../stripe-payments/stripe-refund.service';
import { StripePaymentsDatabaseService } from '../stripe-payments/stripe-payments-database.service';
import { stripeRefundWalletKey } from '../stripe-payments/stripe-refund-wallet';
import { NotificationsService } from '../notifications/notifications.service';
import { OrderRiskContextService } from './order-risk-context.service';
import { FailedDeliveryReturnsService } from './failed-delivery-returns.service';

export interface ResolutionRequest {
  resolution_type: 'agent_fault' | 'client_fault' | 'item_fault';
  outcome: string; // Required text description
  restore_inventory?: boolean; // Optional, only for item_fault (default: true)
}

const roundMoney = (value: number): number => Math.round(value * 100) / 100;

type FaultKey = 'agent-fault' | 'item-fault' | 'client-fault';

interface LedgerRow {
  account_id: string;
  amount: number | string;
}

/**
 * What already happened to the money for a failed order, read from the ledger (not
 * from order_holds alone: after item settlement the item hold is zeroed and the
 * merchant has been paid).
 */
export interface FailedDeliveryMoney {
  /** Client "Order item payment" rows (item settlement ran at pickup). */
  itemPayments: LedgerRow[];
  /** Merchant earnings credited to the seller for this order. */
  merchantEarnings: LedgerRow[];
  /** Rendasua HQ ledger account that funds the refund when the seller was already paid. */
  hqAccountId?: string | null;
  /** Card orders: the captured charge, if any. */
  card: {
    stripeTransactionId: string;
    walletAccountId: string | null;
    amount: number;
    captured: boolean;
  } | null;
}

export const NO_SETTLED_MONEY: FailedDeliveryMoney = {
  itemPayments: [],
  merchantEarnings: [],
  card: null,
};

/** A resolution claimed by another request is left alone for this long. */
const RESOLUTION_LEASE_MS = 60_000;

const sumRows = (rows: LedgerRow[]): number =>
  roundMoney(rows.reduce((acc, r) => acc + Number(r.amount || 0), 0));

const FAULT_KEY: Record<ResolutionRequest['resolution_type'], FaultKey> = {
  agent_fault: 'agent-fault',
  item_fault: 'item-fault',
  client_fault: 'client-fault',
};

/** application_configurations key: client-fault failed delivery fee, % of the item subtotal. */
export const FAILED_DELIVERY_FEE_PERCENT_KEY = 'failed_delivery_fee_percent';

@Injectable()
export class FailedDeliveriesService {
  private readonly logger = new Logger(FailedDeliveriesService.name);

  constructor(
    private readonly hasuraUserService: HasuraUserService,
    private readonly hasuraSystemService: HasuraSystemService,
    private readonly accountsService: AccountsService,
    private readonly ordersService: OrdersService,
    @Optional() private readonly stripeRefundService?: StripeRefundService,
    @Optional() private readonly stripeDb?: StripePaymentsDatabaseService,
    @Optional() private readonly notifications?: NotificationsService,
    @Optional() private readonly riskContext?: OrderRiskContextService,
    @Optional() private readonly returns?: FailedDeliveryReturnsService
  ) {}

  /**
   * Get all active failure reasons
   * @param language Language code ('en' or 'fr'), defaults to 'fr'
   */
  async getFailureReasons(language: 'en' | 'fr' = 'fr') {
    const query = `
      query GetFailureReasons {
        delivery_failure_reasons(
          where: { is_active: { _eq: true } }
          order_by: { sort_order: asc }
        ) {
          id
          reason_key
          reason_en
          reason_fr
          is_active
          sort_order
        }
      }
    `;

    const result = await this.hasuraSystemService.executeQuery(query, {});

    return result.delivery_failure_reasons.map((reason: any) => ({
      id: reason.id,
      reason_key: reason.reason_key,
      reason: language === 'fr' ? reason.reason_fr : reason.reason_en,
      reason_en: reason.reason_en,
      reason_fr: reason.reason_fr,
      is_active: reason.is_active,
      sort_order: reason.sort_order,
    }));
  }

  /**
   * Get failed deliveries for a business
   */
  async getFailedDeliveriesForLocation(
    businessId: string,
    locationId: string,
    filters?: {
      status?: 'pending' | 'completed';
      resolution_type?: string;
    }
  ) {
    return this.getFailedDeliveries(businessId, filters as any, {
      skipAuth: true,
      locationId,
    });
  }

  async getFailedDeliveries(
    businessId: string,
    filters?: {
      status?: 'pending' | 'completed';
      resolution_type?: 'agent_fault' | 'client_fault' | 'item_fault';
    },
    options?: { skipAuth?: boolean; locationId?: string }
  ) {
    if (!options?.skipAuth) {
      const user = await this.hasuraUserService.getUser();
      if (
        !isActivePersona(user, 'business') ||
        !user.business ||
        user.business.id !== businessId
      ) {
        throw new HttpException(
          'Access denied. You can only view failed deliveries for your own business.',
          HttpStatus.FORBIDDEN
        );
      }
    }

    const variables: any = { businessId };
    const orderFilter = options?.locationId
      ? `order: {business_id: {_eq: $businessId}, business_location_id: {_eq: $locationId}}`
      : `order: {business_id: {_eq: $businessId}}`;
    if (options?.locationId) variables.locationId = options.locationId;
    const whereConditions: string[] = [orderFilter];

    if (filters?.status) {
      whereConditions.push(`status: {_eq: $status}`);
      variables.status = filters.status;
    }

    if (filters?.resolution_type) {
      whereConditions.push(`resolution_type: {_eq: $resolutionType}`);
      variables.resolutionType = filters.resolution_type;
    }

    const whereClause = `{${whereConditions.join(', ')}}`;

    const query = `
      query GetFailedDeliveries($businessId: uuid!, $locationId: uuid, $status: failed_delivery_status_enum, $resolutionType: failed_delivery_resolution_type_enum) {
        failed_deliveries(
          where: ${whereClause}
          order_by: { created_at: desc }
        ) {
          id
          order_id
          failure_reason_id
          notes
          status
          resolution_type
          outcome
          resolved_by
          resolved_at
          created_at
          updated_at
          order {
            id
            order_number
            current_status
            total_amount
            subtotal
            pricing_version
            merchant_items_subtotal
            base_delivery_fee
            per_km_delivery_fee
            delivery_fee_waived
            tax_amount
            currency
            business_id
            created_at
            client {
              id
              user {
                id
                first_name
                last_name
                email
                phone_number
              }
            }
            business {
              id
              user_id
            }
            assigned_agent {
              id
              user {
                id
                preferred_language
                first_name
                last_name
                email
                phone_number
              }
            }
            delivery_address {
              id
              address_line_1
              address_line_2
              city
              state
              postal_code
              country
            }
          }
          failure_reason {
            id
            reason_key
            reason_en
            reason_fr
          }
        }
      }
    `;

    const result = await this.hasuraSystemService.executeQuery(
      query,
      variables
    );
    return result.failed_deliveries || [];
  }

  /**
   * Get a specific failed delivery by order ID
   */
  async getFailedDelivery(orderId: string, options?: { skipAuth?: boolean }) {
    const query = `
      query GetFailedDelivery($orderId: uuid!) {
        failed_deliveries(where: { order_id: { _eq: $orderId } }) {
          id
          order_id
          failure_reason_id
          notes
          status
          resolution_type
          outcome
          resolved_by
          resolved_at
          created_at
          updated_at
          order {
            id
            order_number
            current_status
            payment_method
            total_amount
            base_delivery_fee
            per_km_delivery_fee
            delivery_fee_waived
            tax_amount
            service_fee
            pricing_version
            merchant_items_subtotal
            item_tax_amount
            commission_tax_amount
            service_fee_tax_amount
            client_charged_total
            business_net_total
            currency
            business_id
            business_location_id
            payment_source
            payment_status
            created_at
            client {
              id
              user {
                id
                first_name
                last_name
                email
                phone_number
              }
            }
            business {
              id
              user_id
            }
            assigned_agent {
              id
              user {
                id
                first_name
                last_name
                email
                phone_number
              }
            }
            order_items {
              id
              business_inventory_id
              item_variant_id
              quantity
              variant_snapshot
              item {
                is_perishable
              }
            }
            delivery_address {
              id
              address_line_1
              address_line_2
              city
              state
              postal_code
              country
            }
          }
          failure_reason {
            id
            reason_key
            reason_en
            reason_fr
          }
        }
      }
    `;

    const result = await this.hasuraSystemService.executeQuery(query, {
      orderId,
    });

    if (!result.failed_deliveries || result.failed_deliveries.length === 0) {
      throw new HttpException(
        'Failed delivery not found',
        HttpStatus.NOT_FOUND
      );
    }

    const failedDelivery = result.failed_deliveries[0];

    if (!options?.skipAuth) {
      const user = await this.hasuraUserService.getUser();
      if (
        !isActivePersona(user, 'business') ||
        !user.business ||
        failedDelivery.order.business_id !== user.business.id
      ) {
        throw new HttpException(
          'Access denied. You can only view failed deliveries for your own business.',
          HttpStatus.FORBIDDEN
        );
      }
    }

    return failedDelivery;
  }

  async getFailedDeliveryForActor(
    orderId: string,
    actor: AuthorizedBusinessActor
  ) {
    const failedDelivery = await this.getFailedDelivery(orderId, {
      skipAuth: true,
    });
    if (failedDelivery.order?.business_id !== actor.businessId) {
      throw new HttpException(
        'Access denied. You can only view failed deliveries for your own business.',
        HttpStatus.FORBIDDEN
      );
    }
    if (
      actor.locationId &&
      failedDelivery.order?.business_location_id !== actor.locationId
    ) {
      throw new HttpException(
        'Access denied. You can only view failed deliveries for your assigned location.',
        HttpStatus.FORBIDDEN
      );
    }
    return failedDelivery;
  }

  /**
   * Resolve a failed delivery
   */
  async resolveFailedDeliveryForActor(
    orderId: string,
    resolution: ResolutionRequest,
    actor: AuthorizedBusinessActor
  ) {
    return this.resolveFailedDelivery(orderId, resolution, actor);
  }

  async resolveFailedDelivery(
    orderId: string,
    resolution: ResolutionRequest,
    actor?: AuthorizedBusinessActor
  ) {
    let resolvedBy = actor?.userId;
    if (!actor) {
      const user = await this.hasuraUserService.getUser();
      if (!isActivePersona(user, 'business') || !user.business) {
        throw new HttpException(
          'Only business users can resolve failed deliveries',
          HttpStatus.FORBIDDEN
        );
      }
      resolvedBy = user.id;
    }

    // Get failed delivery and order details
    const failedDelivery = await this.getFailedDelivery(orderId, {
      skipAuth: !!actor,
    });

    if (actor) {
      const scopedOrder = failedDelivery.order;
      if (scopedOrder.business_id !== actor.businessId) {
        throw new HttpException(
          'Access denied. You can only resolve failed deliveries for your own business.',
          HttpStatus.FORBIDDEN
        );
      }
      if (
        actor.locationId &&
        scopedOrder.business_location_id !== actor.locationId
      ) {
        throw new HttpException(
          'Access denied. You can only resolve failed deliveries for your assigned location.',
          HttpStatus.FORBIDDEN
        );
      }
    }

    if (failedDelivery.status === 'completed') {
      throw new HttpException(
        'This failed delivery has already been resolved',
        HttpStatus.BAD_REQUEST
      );
    }

    const order = failedDelivery.order;
    if (order.current_status !== 'failed') {
      throw new HttpException(
        `Only failed orders can be resolved (order is ${order.current_status})`,
        HttpStatus.CONFLICT
      );
    }
    const resolutionType = resolution.resolution_type;
    if (!FAULT_KEY[resolutionType]) {
      throw new HttpException('Invalid resolution type', HttpStatus.BAD_REQUEST);
    }

    // One resolution at a time, and never two different fault types: CAS on
    // failed_deliveries (status pending, resolution_type null) -> resolution_type.
    // A same-type retry resumes after the lease; every money leg below is keyed.
    const resumed = await this.claimResolution(failedDelivery, resolutionType);

    if (order.payment_method === 'cash_at_delivery') {
      // Rendasua covers refusals and no-shows. The agent's advance was recorded
      // when the delivery failed. Resolving the case moves no wallet money:
      // cash-at-delivery holds are bookkeeping only.
      try {
        const closed = await this.hasuraSystemService.executeMutation<{
          update_order_holds: { affected_rows: number } | null;
        }>(
          `mutation CloseFailedCashDeliveryHold($orderId: uuid!) {
            update_order_holds(
              where: {
                order_id: { _eq: $orderId }
                status: { _eq: active }
                order: {
                  payment_method: { _eq: "cash_at_delivery" }
                  current_status: { _eq: failed }
                }
              }
              _set: { status: cancelled, client_hold_amount: 0, delivery_fees: 0 }
            ) { affected_rows }
          }`,
          { orderId: order.id }
        );
        if (!closed?.update_order_holds) {
          throw new Error('Could not close order hold for order ' + order.id);
        }
        if (!this.isPerishableOrder(order)) {
          await this.returns?.openReturn({
            failedDeliveryId: failedDelivery.id,
            order,
            fault: resolutionType,
            clawbackAmount: 0,
            restoreInventory:
              resolutionType === 'item_fault' ? (resolution.restore_inventory ?? true) : true,
          });
        }
      } catch (error) {
        if (!resumed) await this.releaseResolutionClaim(failedDelivery.id, resolutionType);
        throw error;
      }
      await this.completeResolution(failedDelivery.id, resolutionType, {
        outcome: resolution.outcome,
        resolved_by: resolvedBy,
        resolved_at: new Date().toISOString(),
      });
      return {
        success: true,
        message: 'Failed delivery resolved successfully',
      };
    }

    let clientFeeShortfall = 0;
    let claimHeld = true;
    let sellerPaid = 0;
    let platformRefund = 0;
    let returnOpened = false;
    let perishable = false;
    let perishableShortfall = 0;
    try {
      const { hold, money, blockers } = await this.loadMoney(order);
      if (blockers.length) {
        throw new HttpException(blockers.join('; '), HttpStatus.CONFLICT);
      }
      if (sumRows(money.itemPayments) > 0 && !money.hqAccountId) {
        throw new HttpException(
          'Rendasua account not found for the platform-funded refund',
          HttpStatus.INTERNAL_SERVER_ERROR
        );
      }
      if (!resumed && money.priorRefunds) {
        throw new HttpException(
          'This order already has a refund; resolve it from the refund case instead',
          HttpStatus.CONFLICT
        );
      }

      // Fee before any money moves (a config read error aborts cleanly).
      const fee =
        resolutionType === 'client_fault' ? await this.resolveClientFaultFee(order) : 0;

      // Card first: if Stripe refuses, nothing in the ledger has moved yet.
      await this.refundCard(order, money, fee);
      claimHeld = false; // money may have moved: keep the claim for a same-type retry

      switch (resolutionType) {
        case 'agent_fault':
          await this.resolveAgentFault(order, hold, money);
          break;
        case 'item_fault':
          await this.resolveItemFault(order, hold, money);
          break;
        case 'client_fault':
          clientFeeShortfall = await this.resolveClientFault(order, hold, money, fee);
          break;
      }
      sellerPaid = sumRows(money.merchantEarnings);
      platformRefund = sumRows(money.itemPayments);
      perishable = this.isPerishableOrder(order);
      if (perishable) {
        // Perishable items are not returned (nothing to put back on a shelf): the fault
        // decides who bears the loss. Item fault: the seller bears it, so their earnings
        // are taken back now (keyed, safe to retry). Agent / client fault: the platform
        // bears the refund (fault rules above). No return, no restock.
        if (resolutionType === 'item_fault' && sellerPaid > 0) {
          if (!this.returns) {
            throw new HttpException('Seller recovery is not available', HttpStatus.INTERNAL_SERVER_ERROR);
          }
          perishableShortfall = (
            await this.returns.recoverEarnings(order, 'item_fault', sellerPaid)
          ).shortfall;
        }
      } else {
        // The item is with the agent: open the return (agent hands it over, seller
        // accepts). Stock and, for an item fault, the seller clawback happen on accept.
        returnOpened =
          (await this.returns?.openReturn({
            failedDeliveryId: failedDelivery.id,
            order,
            fault: resolutionType,
            clawbackAmount: sellerPaid,
            restoreInventory:
              resolutionType === 'item_fault' ? (resolution.restore_inventory ?? true) : true,
          })) ?? false;
      }
    } catch (error) {
      if (claimHeld) await this.releaseResolutionClaim(failedDelivery.id, resolutionType);
      throw error;
    }

    // Seller already paid: the platform funded the refund, and ops follow up with the
    // seller (durable, listable record written in the same CAS that completes it).
    const followUp = sellerPaid > 0;
    // Perishables have no return to wait for: the follow-up is closed on the spot unless
    // the earnings could not be fully taken back (item fault), which ops settle by hand.
    const followUpState = !followUp
      ? null
      : perishable && perishableShortfall <= 0
        ? 'closed'
        : 'open';
    const followUpNote =
      !perishable || !followUp
        ? null
        : resolutionType !== 'item_fault'
          ? 'Perishable: no return, written off by fault. Rendasua bore the refund.'
          : perishableShortfall > 0
            ? `Perishable item fault: no return. Earnings taken back at resolution, ${perishableShortfall} ${order.currency} short. Settle the rest with the seller.`
            : 'Perishable item fault: no return. Seller earnings taken back at resolution.';
    const completed = await this.completeResolution(failedDelivery.id, resolutionType, {
      outcome: this.outcomeWithShortfall(
        resolution.outcome,
        clientFeeShortfall,
        order.currency
      ),
      resolved_by: resolvedBy,
      resolved_at: new Date().toISOString(),
      ...(followUp
        ? {
            platform_refund_amount: platformRefund,
            platform_refund_at: new Date().toISOString(),
            seller_followup_state: followUpState,
            ...(followUpNote ? { seller_followup_note: followUpNote } : {}),
          }
        : {}),
    });
    if (completed && followUpState === 'open') {
      await this.alertFollowUp(
        order,
        resolutionType,
        platformRefund,
        sellerPaid,
        perishableShortfall > 0
          ? {
              reason: 'clawback_short',
              amountLabel: `${perishableShortfall} ${order.currency} not recovered`,
            }
          : undefined
      );
    }

    // Not idempotent: only the request that completed the resolution restocks. The item
    // is still with the agent, so when a return is open (or the seller was already paid)
    // stock is restored when the seller accepts the return instead.
    if (
      completed &&
      !followUp &&
      !returnOpened &&
      !perishable &&
      resolutionType === 'item_fault' &&
      (resolution.restore_inventory ?? true) &&
      order.order_items
    ) {
      try {
        await this.ordersService.updateReservedQuantities(order.order_items, 'decrement');
      } catch (error: any) {
        this.logger.error(
          `Failed to restore inventory for order ${order.order_number}: ${error.message}`
        );
        // Don't fail the resolution if inventory restoration fails
      }
    }

    return {
      success: true,
      message: 'Failed delivery resolved successfully',
      ...(clientFeeShortfall > 0
        ? { client_fee_shortfall: clientFeeShortfall }
        : {}),
    };
  }

  /**
   * CAS-claim the resolution. Returns true when this is a resumed same-type retry
   * (an earlier attempt claimed it and may have moved money).
   */
  private async claimResolution(
    failedDelivery: { id: string; resolution_type?: string | null; updated_at?: string | null },
    resolutionType: string
  ): Promise<boolean> {
    const fresh = await this.hasuraSystemService.executeMutation<{
      update_failed_deliveries: { affected_rows: number } | null;
    }>(
      `mutation ClaimFailedDeliveryResolution($id: uuid!, $type: failed_delivery_resolution_type_enum!, $now: timestamptz!) {
        update_failed_deliveries(
          where: { id: { _eq: $id }, status: { _eq: pending }, resolution_type: { _is_null: true } }
          _set: { resolution_type: $type, updated_at: $now }
        ) { affected_rows }
      }`,
      { id: failedDelivery.id, type: resolutionType, now: new Date().toISOString() }
    );
    if ((fresh?.update_failed_deliveries?.affected_rows ?? 0) === 1) return false;

    // Someone claimed it already. Same type and the lease expired -> resume.
    const leaseCutoff = new Date(Date.now() - RESOLUTION_LEASE_MS).toISOString();
    const resume = await this.hasuraSystemService.executeMutation<{
      update_failed_deliveries: { affected_rows: number } | null;
    }>(
      `mutation ResumeFailedDeliveryResolution($id: uuid!, $type: failed_delivery_resolution_type_enum!, $cutoff: timestamptz!, $now: timestamptz!) {
        update_failed_deliveries(
          where: {
            id: { _eq: $id }
            status: { _eq: pending }
            resolution_type: { _eq: $type }
            updated_at: { _lt: $cutoff }
          }
          _set: { updated_at: $now }
        ) { affected_rows }
      }`,
      { id: failedDelivery.id, type: resolutionType, cutoff: leaseCutoff, now: new Date().toISOString() }
    );
    if ((resume?.update_failed_deliveries?.affected_rows ?? 0) === 1) return true;
    throw new HttpException(
      failedDelivery.resolution_type && failedDelivery.resolution_type !== resolutionType
        ? `This failed delivery is already being resolved as ${failedDelivery.resolution_type}`
        : 'This failed delivery is being resolved; try again in a minute',
      HttpStatus.CONFLICT
    );
  }

  /** Nothing moved: give the claim back so any resolution type can be chosen. */
  private async releaseResolutionClaim(id: string, resolutionType: string): Promise<void> {
    await this.hasuraSystemService
      .executeMutation(
        `mutation ReleaseFailedDeliveryResolution($id: uuid!, $type: failed_delivery_resolution_type_enum!) {
          update_failed_deliveries(
            where: { id: { _eq: $id }, status: { _eq: pending }, resolution_type: { _eq: $type } }
            _set: { resolution_type: null }
          ) { affected_rows }
        }`,
        { id, type: resolutionType }
      )
      .catch((error: unknown) =>
        this.logger.error(
          `Failed to release failed-delivery claim ${id}: ${
            error instanceof Error ? error.message : String(error)
          }`
        )
      );
  }

  private async completeResolution(
    id: string,
    resolutionType: string,
    updates: Record<string, unknown>
  ): Promise<boolean> {
    const res = await this.hasuraSystemService.executeMutation<{
      update_failed_deliveries: { affected_rows: number } | null;
    }>(
      `mutation CompleteFailedDeliveryResolution($id: uuid!, $type: failed_delivery_resolution_type_enum!, $updates: failed_deliveries_set_input!) {
        update_failed_deliveries(
          where: { id: { _eq: $id }, status: { _eq: pending }, resolution_type: { _eq: $type } }
          _set: $updates
        ) { affected_rows }
      }`,
      { id, type: resolutionType, updates: { ...updates, status: 'completed' } }
    );
    return (res?.update_failed_deliveries?.affected_rows ?? 0) === 1;
  }

  /**
   * Holds (zeros when there is no order_holds row: no 404), settled item money and
   * the card charge. Blockers: settlement in flight, delivery already settled.
   */
  private async loadMoney(order: any): Promise<{
    hold: { client_hold_amount: number; agent_hold_amount: number; delivery_fees: number };
    money: FailedDeliveryMoney & { priorRefunds: boolean };
    blockers: string[];
  }> {
    const res = await this.hasuraSystemService.executeQuery<any>(
      `query FailedDeliveryMoney($orderId: uuid!) {
        order_holds(where: { order_id: { _eq: $orderId } }, limit: 1) {
          id
          client_hold_amount
          agent_hold_amount
          delivery_fees
          currency
          item_settlement_completed_at
          item_settlement_claimed_at
          delivery_settlement_completed_at
        }
        item_payments: account_transactions(
          where: {
            reference_id: { _eq: $orderId }
            transaction_type: { _eq: payment }
            _or: [
              { idempotency_key: { _like: "settle:item:payment:%" } }
              { memo: { _like: "Order item payment for order %" } }
            ]
          }
        ) { account_id amount }
        merchant_earnings: account_transactions(
          where: {
            reference_id: { _eq: $orderId }
            transaction_type: { _eq: deposit }
            memo: { _like: "Merchant earnings for order %" }
          }
        ) { account_id amount }
        order_refund_payments(
          where: { order_id: { _eq: $orderId }, status: { _in: [pending, processing, succeeded] } }
          limit: 1
        ) { id }
        stripe_refunds(
          where: { order_id: { _eq: $orderId }, status: { _in: ["pending", "succeeded"] } }
          limit: 1
        ) { id }
      }`,
      { orderId: order.id }
    );
    const row = res?.order_holds?.[0] ?? null;
    const hold = {
      client_hold_amount: Number(row?.client_hold_amount ?? 0),
      agent_hold_amount: Number(row?.agent_hold_amount ?? 0),
      delivery_fees: Number(row?.delivery_fees ?? 0),
    };
    const blockers: string[] = [];
    if (row?.item_settlement_claimed_at && !row?.item_settlement_completed_at) {
      blockers.push('Item settlement is still running for this order; try again in a few minutes');
    }
    if (row?.delivery_settlement_completed_at) {
      blockers.push('Delivery was already settled for this order; use an admin refund');
    }
    const card = await this.loadCardCharge(order);
    const itemPayments: LedgerRow[] = res?.item_payments ?? [];
    return {
      hold,
      money: {
        itemPayments,
        merchantEarnings: res?.merchant_earnings ?? [],
        hqAccountId: sumRows(itemPayments) > 0 ? await this.loadHqAccountId(order) : null,
        card,
        priorRefunds:
          (res?.order_refund_payments?.length ?? 0) > 0 ||
          (res?.stripe_refunds?.length ?? 0) > 0,
      },
      blockers,
    };
  }

  private async loadHqAccountId(order: any): Promise<string | null> {
    const hq = await this.hasuraSystemService.getRendasuaHQUser();
    if (!hq?.id) return null;
    const account = await this.hasuraSystemService.getAccount(hq.id, order.currency);
    return account?.id ?? null;
  }

  private async loadCardCharge(order: any): Promise<FailedDeliveryMoney['card']> {
    if (order.payment_source !== 'credit_card') return null;
    if (!this.stripeDb || !this.stripeRefundService) {
      throw new HttpException(
        'Card refunds are unavailable; try again later',
        HttpStatus.SERVICE_UNAVAILABLE
      );
    }
    const tx = await this.stripeDb.getTransactionByEntityId(order.order_number);
    if (!tx) {
      if (order.payment_status === 'paid') {
        throw new HttpException(
          'Card payment record not found for this order',
          HttpStatus.CONFLICT
        );
      }
      return null;
    }
    return {
      stripeTransactionId: tx.id,
      walletAccountId: tx.account_id ?? null,
      amount: Number(tx.amount || 0),
      captured: tx.status === 'success' || tx.status === 'refunded',
    };
  }

  /**
   * Card orders. Captured: refund the card (charge minus the client-fault fee) with
   * the order's cancellation refund (key refund_<orderId>, capped by earlier refunds,
   * tax-inclusive aware; a retry finds it already refunded). Uncaptured: the same
   * call cancels the authorization. A refusal throws before any ledger move.
   */
  private async refundCard(order: any, money: FailedDeliveryMoney, fee: number): Promise<void> {
    if (!money.card || !this.stripeRefundService) return;
    const result = await this.stripeRefundService.initiateOrderRefund({
      orderId: order.id,
      orderNumber: order.order_number,
      cancellationFee: money.card.captured ? fee : 0,
      cancelledBy: 'system',
    });
    if (!result.success) {
      throw new HttpException(
        `Card refund failed: ${result.message}`,
        HttpStatus.BAD_GATEWAY
      );
    }
  }

  /**
   * Client side of every fault: release the order holds, give back the item money if
   * item settlement already took it, and for a captured card move the refunded amount
   * out of the wallet mirror (same once-only key as the Stripe refund webhook, so it
   * is withdrawn exactly once). Returns what is available for a client-fault fee.
   */
  private async refundClient(
    order: any,
    hold: any,
    money: FailedDeliveryMoney,
    fault: FaultKey,
    fee: number
  ): Promise<number> {
    const clientHold = Number(hold.client_hold_amount || 0);
    const deliveryHold = Number(hold.delivery_fees || 0);
    const itemsPaid = sumRows(money.itemPayments);
    let available = 0;
    if (clientHold > 0 || deliveryHold > 0) {
      const account = await this.hasuraSystemService.getAccount(
        order.client.user.id,
        order.currency
      );
      if (clientHold > 0) {
        await this.releaseClientHold(
          order,
          account.id,
          clientHold,
          `Hold released for failed delivery - order ${order.order_number}`,
          fault,
          'client-release'
        );
        available += clientHold;
      }
      if (deliveryHold > 0) {
        await this.releaseClientHold(
          order,
          account.id,
          deliveryHold,
          `Delivery fee hold released for failed delivery - order ${order.order_number}`,
          fault,
          'delivery-release'
        );
        available += deliveryHold;
      }
    }

    // Item settlement already moved the item money to the seller. The platform refunds
    // the client from its own (HQ) account and does NOT take anything back from the
    // seller here; ops follow up (failed_deliveries.seller_followup_state). The HQ debit
    // comes first so the platform never mints the client's refund.
    if (itemsPaid > 0) {
      if (!money.hqAccountId) {
        throw new HttpException(
          'Rendasua account not found for the platform-funded refund',
          HttpStatus.INTERNAL_SERVER_ERROR
        );
      }
      const funded = await this.accountsService.registerTransaction({
        accountId: money.hqAccountId,
        amount: itemsPaid,
        transactionType: 'payment',
        memo: `Platform-funded refund - order ${order.order_number} (${fault.replace('-', ' ')}; seller already paid)`,
        referenceId: order.id,
        allowNegative: true,
        idempotencyKey: this.failedDeliveryKey(fault, 'platform-funding', order.id),
      });
      if (!funded?.success) {
        throw new HttpException(
          `Platform-funded refund failed: ${funded?.error ?? 'unknown'}`,
          HttpStatus.INTERNAL_SERVER_ERROR
        );
      }
    }
    for (const [index, row] of money.itemPayments.entries()) {
      const amount = roundMoney(Number(row.amount || 0));
      if (amount <= 0) continue;
      const result = await this.accountsService.registerTransaction({
        accountId: row.account_id,
        amount,
        transactionType: 'refund',
        memo: `Refund for failed delivery - order ${order.order_number} (items, funded by Rendasua)`,
        referenceId: order.id,
        idempotencyKey: this.failedDeliveryKey(
          fault,
          index === 0 ? 'items-refund' : `items-refund-${index}`,
          order.id
        ),
      });
      if (!result?.success) {
        throw new HttpException(
          `Item refund failed: ${result?.error ?? 'unknown'}`,
          HttpStatus.INTERNAL_SERVER_ERROR
        );
      }
    }
    available += itemsPaid;

    if (money.card?.captured) {
      available -= await this.withdrawCardMirror(order, money.card, fee);
    }
    return roundMoney(Math.max(0, available));
  }

  /** The card refund leaves the wallet mirror once (webhook shares the key). */
  private async withdrawCardMirror(
    order: any,
    card: NonNullable<FailedDeliveryMoney['card']>,
    fee: number
  ): Promise<number> {
    const target = roundMoney(Math.max(0, card.amount - fee));
    if (target <= 0) return 0;
    const accountId =
      card.walletAccountId ??
      (await this.hasuraSystemService.getAccount(order.client.user.id, order.currency))?.id;
    if (!accountId) {
      throw new HttpException('Client wallet not found', HttpStatus.INTERNAL_SERVER_ERROR);
    }
    const key = stripeRefundWalletKey(card.stripeTransactionId);
    const existing = await this.existingTransactionAmount(key);
    if (existing !== null) return roundMoney(existing);
    const balance = await this.availableBalance(accountId);
    const amount = roundMoney(Math.min(target, Math.max(0, balance)));
    if (amount < target) {
      reportMoneyAnomaly(
        this.logger,
        'failed_delivery_card_mirror_short',
        `order=${order.order_number} orderId=${order.id} card refund ${target} but wallet has ${balance} ${order.currency}`,
        { orderId: order.id, target, balance }
      );
    }
    if (amount <= 0) return 0;
    const result = await this.accountsService.registerWithdrawalIfNotExists({
      accountId,
      amount,
      memo: `Refunded to card - order ${order.order_number} (failed delivery)`,
      referenceId: card.stripeTransactionId,
      idempotencyKey: key,
    });
    if (!result?.success) {
      // The card was refunded; leaving the wallet credited would refund twice.
      throw new HttpException(
        `Card refund wallet update failed: ${(result as { error?: string })?.error ?? 'unknown'}`,
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
    return amount;
  }

  /** Ops alert for the follow-up with the seller. Never fails the resolution. */
  /**
   * Perishable = every item on the order is marked perishable (items.is_perishable, the
   * existing marker). A mixed order still has something to bring back, so it follows the
   * normal return flow.
   */
  private isPerishableOrder(order: any): boolean {
    const items: any[] = order.order_items ?? [];
    return items.length > 0 && items.every((i) => i.item?.is_perishable === true);
  }

  private async alertFollowUp(
    order: any,
    fault: string,
    platformRefund: number,
    sellerPaid: number,
    override?: { reason: 'clawback_short'; amountLabel: string }
  ): Promise<void> {
    try {
      await this.notifications?.notifyOpsFailedDeliveryFollowup({
        orderId: order.id,
        orderNumber: order.order_number,
        reason: override?.reason ?? 'platform_refund',
        fault,
        amountLabel:
          override?.amountLabel ??
          `${platformRefund} ${order.currency} refunded by Rendasua; seller paid ${sellerPaid} ${order.currency}`,
        action: await this.riskContext?.load(order.id),
      });
    } catch (error: unknown) {
      this.logger.error(
        `failed_delivery_followup alert failed for ${order.id}: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }
  }

  /** Admin queue: failed deliveries the platform refunded after the seller was paid. */
  async listSellerFollowups(state: 'open' | 'closed' = 'open', limit = 100) {
    const res = await this.hasuraSystemService.executeQuery<{
      failed_deliveries: unknown[];
    }>(
      `query AdminFailedDeliveryFollowups($state: String!, $limit: Int!) {
        failed_deliveries(
          where: { seller_followup_state: { _eq: $state } }
          order_by: { platform_refund_at: asc }
          limit: $limit
        ) {
          id order_id resolution_type outcome platform_refund_amount platform_refund_at
          seller_followup_state seller_followup_note
          failed_delivery_return { state handed_over_at clawback_amount clawback_taken }
          order {
            order_number currency total_amount
            business { name user { phone_number } }
            assigned_agent { user { first_name last_name phone_number } }
          }
        }
      }`,
      { state, limit: Math.min(Math.max(limit, 1), 200) }
    );
    return { followups: res?.failed_deliveries ?? [] };
  }

  /** Ops closes a follow-up (settled with the seller by hand). Idempotent. */
  async closeSellerFollowup(orderId: string, note: string): Promise<{ closed: boolean }> {
    const res = await this.hasuraSystemService.executeMutation<{
      update_failed_deliveries: { affected_rows: number } | null;
    }>(
      `mutation CloseFailedDeliveryFollowup($orderId: uuid!, $note: String!) {
        update_failed_deliveries(
          where: { order_id: { _eq: $orderId }, seller_followup_state: { _eq: "open" } }
          _set: { seller_followup_state: "closed", seller_followup_note: $note }
        ) { affected_rows }
      }`,
      { orderId, note: note.trim().slice(0, 500) }
    );
    return { closed: (res?.update_failed_deliveries?.affected_rows ?? 0) > 0 };
  }

  private async availableBalance(accountId: string): Promise<number> {
    const res = await this.hasuraSystemService.executeQuery<{
      accounts_by_pk: { available_balance: number | string } | null;
    }>(
      `query FailedDeliveryAccountBalance($id: uuid!) {
        accounts_by_pk(id: $id) { available_balance }
      }`,
      { id: accountId }
    );
    return Number(res?.accounts_by_pk?.available_balance ?? 0);
  }

  /**
   * Agent fault: the agent's hold for this order is FORFEITED to the business, or to
   * Rendasua (HQ) when the seller was already paid (Samuel 2026-12-06): then the platform
   * funded the client's refund and the forfeit offsets it, so the business is not paid
   * twice.
   *
   * QA F2: one SQL function, forfeit_agent_order_hold, moves min(net held,
   * agent_hold_amount) from the agent's withheld balance straight to the business
   * (forfeit + deposit rows, one transaction, once per order; see the migration
   * 20261020010000 header). The old three steps (release -> payment -> deposit) could
   * crash half-way and passed the money through the agent's available balance.
   * Returns the amount the business received for this order.
   *
   * Less than agent_hold_amount, or 0, is a money alert (agent_fault_compensation_short)
   * with expected and actual figures. QA F1: before alerting, the forfeit row is read
   * again by its key, so a concurrent duplicate resolution (which found the row already
   * written, or lost a race) does not raise a false alert.
   */
  private async forfeitAgentHold(
    order: any,
    agentAccountId: string,
    /** Where the forfeit goes: the business account, or the HQ account when toPlatform. */
    destinationAccountId: string | null,
    expected: number,
    toPlatform = false
  ): Promise<number> {
    const businessAccountId = destinationAccountId;
    const who = toPlatform ? 'Rendasua' : 'the business';
    const forfeitKey = this.failedDeliveryKey('agent-fault', 'agent-forfeit', order.id);
    let moved = 0;
    let reason = '';
    if (!businessAccountId) {
      // Nothing to forfeit to: leave the hold in place (withheld) for a human or the
      // stranded-hold reconciler rather than take money from the agent for nobody.
      reason = ` (no ${toPlatform ? 'Rendasua' : 'business'} account: hold left in place)`;
    } else {
      const result = await forfeitAgentOrderHold(this.hasuraSystemService, {
        agentAccountId,
        businessAccountId,
        orderId: order.id,
        cap: Number(expected || 0),
        forfeitMemo: `Agent hold forfeited for failed delivery - order ${order.order_number} (agent fault)`,
        businessMemo: toPlatform
          ? `Agent hold forfeited to Rendasua - order ${order.order_number} (agent fault; offsets the platform-funded refund)`
          : `Agent hold retained for failed delivery - order ${order.order_number} (agent fault)`,
      });
      if (!result.success) {
        reportMoneyAnomaly(
          this.logger,
          AGENT_HOLD_RELEASE_FAILED_MARKER,
          `order=${order.order_number} orderId=${order.id} agent hold forfeit failed (agent-fault): ${result.error}`,
          { orderId: order.id, accountId: agentAccountId, amount: expected, path: 'failed-delivery:agent-fault' }
        );
      }
      moved = roundMoney(result.forfeited);
    }
    const target = roundMoney(Number(expected || 0));
    if (moved < target && businessAccountId) {
      // QA F1: re-check the once-per-order forfeit row before alerting.
      const existing = await this.existingTransactionAmount(forfeitKey).catch(() => null);
      if (existing !== null) moved = Math.max(moved, roundMoney(existing));
    }
    if (moved < target) {
      reportMoneyAnomaly(
        this.logger,
        AGENT_FAULT_COMPENSATION_SHORT_MARKER,
        `order=${order.order_number} orderId=${order.id} agent-fault compensation short: ` +
          `expected=${expected} actual=${moved} ${order.currency}${reason} (only what was taken from the agent is paid to ${who})`,
        { orderId: order.id, accountId: agentAccountId, expected, actual: moved }
      );
    }
    return moved;
  }

  private async existingTransactionAmount(key: string): Promise<number | null> {
    const res = await this.hasuraSystemService.executeQuery<{
      account_transactions: Array<{ amount: number | string }>;
    }>(
      `query FindTransactionByIdempotencyKey($keys: [String!]!) {
        account_transactions(where: { idempotency_key: { _in: $keys } }, limit: 1) {
          id
          amount
          idempotency_key
        }
      }`,
      { keys: [key] }
    );
    const row = res?.account_transactions?.[0];
    return row ? Number(row.amount) : null;
  }

  /**
   * Atomic agent hold release (release_agent_order_hold): min(net held for this agent
   * and order, agent_hold_amount) under the account row lock, so a retried resolution,
   * a second fault path or the stranded-hold reconciler cannot release it twice. A
   * failure is a money alert (the old write's result was not checked at all).
   */
  private async releaseAgentHold(
    order: any,
    accountId: string,
    amount: number,
    fault: string
  ): Promise<void> {
    const result = await releaseAgentOrderHold(this.hasuraSystemService, {
      accountId,
      orderId: order.id,
      cap: Number(amount || 0),
      memo: `Hold released for failed delivery - order ${order.order_number}`,
    });
    if (!result.success) {
      reportMoneyAnomaly(
        this.logger,
        AGENT_HOLD_RELEASE_FAILED_MARKER,
        `order=${order.order_number} orderId=${order.id} agent hold release failed (${fault}): ${result.error}`,
        { orderId: order.id, accountId, amount, path: `failed-delivery:${fault}` }
      );
    }
  }

  /**
   * Agent fault: the client gets everything back (holds released, card refunded in
   * full, settled item money refunded from the platform's own account). The seller is
   * not touched (ops follow up) and the platform keeps its commission. The agent's
   * hold for this order is forfeited to the business, or to Rendasua when the seller
   * was already paid (forfeitAgentHold).
   */
  private async resolveAgentFault(
    order: any,
    orderHold: any,
    money: FailedDeliveryMoney = NO_SETTLED_MONEY
  ) {
    await this.refundClient(order, orderHold, money, 'agent-fault', 0);

    // Forfeit the agent hold to the business (QA F2: one atomic SQL function).
    if (orderHold.agent_hold_amount > 0 && order.assigned_agent) {
      const agentAccount = await this.hasuraSystemService.getAccount(
        order.assigned_agent.user.id,
        order.currency
      );
      // Seller already paid: the platform funded the refund, so the forfeit offsets it.
      const toPlatform = sumRows(money.merchantEarnings) > 0 && !!money.hqAccountId;
      const businessUserId = order.business?.user_id;
      const businessAccount =
        !toPlatform && businessUserId
          ? await this.hasuraSystemService.getAccount(businessUserId, order.currency)
          : null;
      await this.forfeitAgentHold(
        order,
        agentAccount.id,
        toPlatform ? money.hqAccountId ?? null : businessAccount?.id ?? null,
        Number(orderHold.agent_hold_amount),
        toPlatform
      );
    }

  }

  /**
   * Item fault: the client gets everything back, funded by the platform when the seller
   * was already paid. The seller's earnings are NOT taken back here: they are taken
   * back only after the item is returned and the seller accepts the return (return
   * flow). The agent's hold is released to the agent (existing policy). Stock is
   * restored by the caller, once, after completion, unless the seller was paid.
   */
  private async resolveItemFault(
    order: any,
    orderHold: any,
    money: FailedDeliveryMoney = NO_SETTLED_MONEY
  ) {
    await this.refundClient(order, orderHold, money, 'item-fault', 0);

    if (orderHold.agent_hold_amount > 0 && order.assigned_agent) {
      const agentAccount = await this.hasuraSystemService.getAccount(
        order.assigned_agent.user.id,
        order.currency
      );

      await this.releaseAgentHold(order, agentAccount.id, orderHold.agent_hold_amount, 'item-fault');
    }

  }

  /**
   * Client-fault failed delivery fee = `failed_delivery_fee_percent`% of the item subtotal
   * after discounts (excludes delivery fee, tax, and the service fee) - the same base and rounding as the
   * client cancellation fee (`fee-percent.util.ts`). Country = delivery address country.
   * Missing row: logged `failed_delivery_fee_config_missing` (error) + 30% default, never a
   * silent 0; a read error propagates (HTTP 500) before any ledger movement.
   */
  async resolveClientFaultFee(order: any): Promise<number> {
    const country = normalizeFeeCountryCode(order.delivery_address?.country);
    const { percent } = await resolveFeePercent(
      this.hasuraSystemService,
      FAILED_DELIVERY_FEE_PERCENT_KEY,
      country,
      this.logger,
      'failed_delivery_fee_config_missing',
      `order=${order.order_number}`
    );
    const base = itemSubtotalAfterDiscounts(order);
    const fee = percentFee(base, percent, order.currency);
    this.logger.log(
      `failed_delivery_fee order=${order.order_number} country=${country ?? 'unknown'} percent=${percent} base=${base} fee=${fee} ${order.currency}`
    );
    return fee;
  }

  /**
   * Resolve client fault: release the order holds, charge the client the failed
   * delivery fee, split what was collected 50/50 to agent and business. Returns the
   * uncollected shortfall (0 when the full fee was collected).
   *
   * The fee is always covered by funds the client already has on hold for this order
   * (items + delivery hold), so a shortfall is an invariant violation, not a normal
   * outcome: it is logged at error level and raised to Sentry (`reportMoneyAnomaly`).
   * The cap at the available balance is purely defensive so the platform never mints
   * money (registerTransaction returns { success:false } rather than throwing).
   */
  private async resolveClientFault(
    order: any,
    orderHold: any,
    money: FailedDeliveryMoney = NO_SETTLED_MONEY,
    presetFee?: number
  ): Promise<number> {
    // Resolve the fee BEFORE any money moves: a config read error / invalid value throws
    // here, so nothing has been released or debited and the resolution can be retried.
    const failureFee = presetFee ?? (await this.resolveClientFaultFee(order));

    // Release the holds, refund settled item money, refund the card minus the fee:
    // what is left in the wallet for this order is what the fee is paid from.
    const heldFunds = await this.refundClient(
      order,
      orderHold,
      money,
      'client-fault',
      failureFee
    );

    // Release agent hold
    if (orderHold.agent_hold_amount > 0 && order.assigned_agent) {
      const agentAccount = await this.hasuraSystemService.getAccount(
        order.assigned_agent.user.id,
        order.currency
      );

      await this.releaseAgentHold(order, agentAccount.id, orderHold.agent_hold_amount, 'client-fault');
    }

    // Invariant: the fee must be covered by what was held for this order.
    if (failureFee > heldFunds) {
      reportMoneyAnomaly(
        this.logger,
        'failed_delivery_fee_hold_insufficient',
        `order=${order.order_number} orderId=${order.id} fee=${failureFee} ` +
          `held=${heldFunds} ${order.currency}: fee exceeds funds held for the order ` +
          `(should be impossible; e.g. item settlement already consumed the hold)`,
        { orderId: order.id, fee: failureFee, held: heldFunds }
      );
    }

    // Charge the client (funds were just released from the hold). Defensive cap at the
    // available balance: registerTransaction does not throw on insufficient funds, it
    // returns { success: false }, so the result must be checked before anyone is paid.
    const clientAccount = await this.hasuraSystemService.getAccount(
      order.client.user.id,
      order.currency
    );
    const collected = await this.collectClientFailureFee(
      order,
      clientAccount,
      failureFee
    );
    const shortfall = roundMoney(failureFee - collected);
    if (shortfall > 0) {
      reportMoneyAnomaly(
        this.logger,
        'failed_delivery_fee_shortfall',
        `order=${order.order_number} orderId=${order.id} fee=${failureFee} ` +
          `collected=${collected} shortfall=${shortfall} ${order.currency}: ` +
          `client could not cover the fee although it was held (should be impossible)`,
        { orderId: order.id, fee: failureFee, collected, shortfall }
      );
    }
    if (collected <= 0) return shortfall;

    // Split only what was actually collected, 50/50 agent / business.
    const agentShare = roundMoney(collected / 2);
    const businessShare = roundMoney(collected - agentShare);

    if (order.assigned_agent) {
      const agentAccount = await this.hasuraSystemService.getAccount(
        order.assigned_agent.user.id,
        order.currency
      );
      await this.creditFailureFeeShare(
        order,
        agentAccount.id,
        agentShare,
        'agent-share'
      );
    }

    const businessUserId = order.business?.user_id;
    if (businessUserId) {
      const businessUserAccount = await this.hasuraSystemService.getAccount(
        businessUserId,
        order.currency
      );
      await this.creditFailureFeeShare(
        order,
        businessUserAccount.id,
        businessShare,
        'business-share'
      );
    }
    return shortfall;
  }

  /** Release part of the client's order hold; a failed release is an anomaly. */
  private async releaseClientHold(
    order: any,
    accountId: string,
    amount: number,
    memo: string,
    fault: FaultKey,
    leg: string
  ): Promise<void> {
    const result = await this.accountsService.registerTransaction({
      accountId,
      amount,
      transactionType: 'release',
      memo,
      referenceId: order.id,
      idempotencyKey: this.failedDeliveryKey(fault, leg, order.id),
    });
    if (!result?.success) {
      reportMoneyAnomaly(
        this.logger,
        'failed_delivery_hold_release_failed',
        `order=${order.order_number} orderId=${order.id} amount=${amount} ` +
          `${order.currency}: ${result?.error ?? 'unknown'}`,
        { orderId: order.id, amount }
      );
    }
  }

  /** Debit min(fee, available balance); returns the amount actually debited. */
  private async collectClientFailureFee(
    order: any,
    clientAccount: any,
    failureFee: number
  ): Promise<number> {
    const available = Number(clientAccount?.available_balance ?? 0);
    const amount = roundMoney(Math.min(failureFee, Math.max(0, available)));
    if (amount <= 0) return 0;
    const result = await this.accountsService.registerTransaction({
      accountId: clientAccount.id,
      amount,
      transactionType: 'withdrawal',
      memo: `Failed delivery fee - order ${order.order_number} (client fault)`,
      referenceId: order.id,
      idempotencyKey: this.failedDeliveryKey('client-fault', 'fee', order.id),
    });
    if (result?.success) return amount;
    reportMoneyAnomaly(
      this.logger,
      'failed_delivery_fee_debit_failed',
      `order=${order.order_number} orderId=${order.id} amount=${amount} ` +
        `${order.currency}: ${result?.error ?? 'unknown'}`,
      { orderId: order.id, amount }
    );
    return 0;
  }

  private async creditFailureFeeShare(
    order: any,
    accountId: string,
    amount: number,
    leg: string
  ): Promise<void> {
    if (amount <= 0) return;
    const result = await this.accountsService.registerTransaction({
      accountId,
      amount,
      transactionType: 'deposit',
      memo: `Failed delivery fee split - order ${order.order_number} (client fault)`,
      referenceId: order.id,
      idempotencyKey: this.failedDeliveryKey('client-fault', leg, order.id),
    });
    if (!result?.success) {
      reportMoneyAnomaly(
        this.logger,
        'failed_delivery_fee_credit_failed',
        `order=${order.order_number} orderId=${order.id} account=${accountId} ` +
          `amount=${amount} ${order.currency}: ${result?.error ?? 'unknown'}`,
        { orderId: order.id, accountId, amount }
      );
    }
  }

  private failedDeliveryKey(resolution: string, leg: string, orderId: string): string {
    return `failed-delivery:${resolution}:${leg}:${orderId}`;
  }

  private outcomeWithShortfall(
    outcome: string,
    shortfall: number,
    currency: string
  ): string {
    if (shortfall <= 0) return outcome;
    return `${outcome} [client fee shortfall not collected: ${shortfall} ${currency}]`;
  }
}

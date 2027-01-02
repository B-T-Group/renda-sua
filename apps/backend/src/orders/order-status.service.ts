import {
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  Optional,
} from '@nestjs/common';
import { clientOrderTotals } from './client-order-totals.util';
import { RepresentativeCompensationService } from '../representative-compensation/representative-compensation.service';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { HasuraUserService } from '../hasura/hasura-user.service';
import { AgentReferralsService } from '../agents/agent-referrals.service';
import { PaymentRoutingService } from '../stripe-payments/payment-routing.service';
import type { NotificationData } from '../notifications/notification-types';
import { OrderQueueService } from './order-queue.service';
import { resolveOrderNotificationAddress } from './order-notification-address.util';
import { CANCELLATION_FEE_PERCENT_KEY } from './cancellation-policy.service';
import {
  normalizeFeeCountryCode,
  resolveFeePercent,
} from './fee-percent.util';
import { isActivePersona } from '../users/persona.util';
import {
  assertNotCashAtDeliveryCompletion,
  cashDeliveryDifferentPayingAgentError,
} from './cash-at-delivery.util';
import type { AuthorizedBusinessActor } from './authorized-business-actor';

export type OrderStatusUpdateOptions = {
  /** Dedicated agent fail-delivery endpoint. */
  agentFailDelivery?: { agentId: string };
  viaCancelEndpoint?: boolean;
  viaSystem?: boolean;
  /** Admin delivery-dispute resolution: allows disputed → complete | failed (system only). */
  viaDisputeResolution?: boolean;
  /** Merchant confirm from POST /orders/confirm (phone gate + pay-after). */
  viaConfirmEndpoint?: boolean;
  /** Business fail-pickup from ready_for_pickup (POST /orders/:id/fail-pickup). */
  viaFailPickupEndpoint?: boolean;
  /** Business/delegate Cash at Pickup completion from ready_for_pickup (POST /orders/:id/complete-cash-pickup). */
  viaCashPickupCompleteEndpoint?: boolean;
  /**
   * Cancel compare-and-set: the status the caller validated. If the order is no
   * longer in this status (or is already cancelled), throw 409 before any write.
   * The conditional update then only matches this status, so exactly one
   * concurrent cancel wins.
   */
  expectedFromStatus?: string;
  /**
   * #642 QA r2 N2: admin cancel only. Stamped into orders.admin_cancel_token by the
   * SAME conditional UPDATE that sets current_status = 'cancelled' (the progress row
   * id), so a resume can prove this cancel flipped the status.
   */
  adminCancelToken?: string;
  /** Invoked when current_status already equals the requested status. */
  onSameStatusReplay?: () => void;
  /**
   * Dedicated pickup endpoint, Cash at Delivery only. Writes the merchant cash
   * handoff and picked_up in one conditional transaction.
   */
  cashDeliveryPickup?: {
    agentId: string;
    userId: string;
    amount: number;
    at: string;
    /** Batch pickup still requires a previously recorded merchant payment. */
    requirePreviousPayment?: boolean;
    onPaymentRecorded?: () => void;
  };
  /**
   * Pickup that continues straight to out_for_delivery: the picked_up step is
   * recorded in status history but does not emit its own status event, so the
   * client and business get a single "on the way" notification.
   */
  skipStatusEvent?: boolean;
  /**
   * PIN or overwrite completion from POST /orders/complete-delivery.
   * Allows out_for_delivery / awaiting_client_confirmation / pending_auto_complete → complete
   * so that path can settle. Generic PATCH must not use this flag.
   */
  viaCompleteDelivery?: boolean;
};

export function isDeliveredToComplete(
  previousStatus: string,
  newStatus: string
): boolean {
  return previousStatus === 'delivered' && newStatus === 'complete';
}

@Injectable()
export class OrderStatusService {
  private readonly logger = new Logger(OrderStatusService.name);

  constructor(
    private readonly hasuraSystemService: HasuraSystemService,
    private readonly hasuraUserService: HasuraUserService,
    private readonly orderQueueService: OrderQueueService,
    private readonly agentReferralsService: AgentReferralsService,
    private readonly paymentRoutingService: PaymentRoutingService,
    @Optional()
    private readonly representativeCompensationService?: RepresentativeCompensationService
  ) {}

  /**
   * Update order status with validation for business workflow.
   * Cancellations must use POST /orders/cancel (viaCancelEndpoint) so Stripe
   * release, inventory restore, and order.cancelled side effects always run.
   */
  async updateOrderStatus(
    orderId: string,
    newStatus: string,
    actorOrOptions?: AuthorizedBusinessActor | OrderStatusUpdateOptions,
    explicitOptions?: OrderStatusUpdateOptions
  ): Promise<any> {
    const { actor, options } = this.parseStatusUpdateArgs(
      actorOrOptions,
      explicitOptions
    );
    const user = await this.resolveStatusUser(actor, options);

    // Get the order to validate ownership and current status
    const getOrderQuery = `
      query GetOrder($orderId: uuid!) {
        orders_by_pk(id: $orderId) {
          id
          order_number
          current_status
          payment_method
          ${
            options?.cashDeliveryPickup
              ? 'merchant_cash_paid_at merchant_cash_paid_by_user_id merchant_cash_amount'
              : ''
          }
          cash_collected_at
          delivery_confirmation_method
          fulfillment_method
          business_id
          deposit_amount
          deposit_mobile_payment_transaction_id
          deposit_status
          deposit_refund_status
          deposit_forfeit_reason
          deposit_forfeited_at
          deposit_forfeited_by_user_id
          deposit_refunded_at
          business {
            user_id
          }
          assigned_agent_id
          assigned_agent {
            user_id
          }
          client_id
          client {
            user_id
          }
        }
      }
    `;

    const orderResult = await this.hasuraSystemService.executeQuery(
      getOrderQuery,
      { orderId }
    );
    const order = orderResult.orders_by_pk;

    if (!order) {
      throw new Error('Order not found');
    }

    // Validate user permissions (ownership via order graph; active persona via user_type_id)
    const isBusinessOwner = actor
      ? order.business_id === actor.businessId
      : isActivePersona(user, 'business') &&
        order.business.user_id === user.id;
    const isAssignedAgent = !!(
      order.assigned_agent_id &&
      order.assigned_agent.user_id === user.id
    );
    const isAnyAgent = isActivePersona(user, 'agent');
    const isClient =
      isActivePersona(user, 'client') &&
      order.client?.user_id === user.id;

    // Special case: Agent can assign ready_for_pickup orders to themselves
    if (
      order.current_status === 'ready_for_pickup' &&
      newStatus === 'assigned_to_agent' &&
      isAnyAgent
    ) {
      // This is allowed - agent is assigning order to themselves
    } else if (
      !options?.viaSystem &&
      !isBusinessOwner &&
      !isAssignedAgent &&
      !isClient
    ) {
      throw new Error('Unauthorized to update this order');
    }

    if (
      ['delivered', 'awaiting_client_confirmation', 'pending_auto_complete', 'complete'].includes(
        newStatus
      ) &&
      !(
        order.current_status === 'complete' &&
        newStatus === 'complete' &&
        (order.cash_collected_at || order.delivery_confirmation_method === 'agent_momo_delivery')
      )
    ) {
      assertNotCashAtDeliveryCompletion(order);
    }

    // Validate status transitions based on user type and current status
    const validTransitions = this.getValidStatusTransitions(
      order.current_status,
      isBusinessOwner,
      isAssignedAgent,
      isClient,
      order.fulfillment_method
    );

    // Special case: Any agent can assign ready_for_pickup orders
    if (
      order.current_status === 'ready_for_pickup' &&
      newStatus === 'assigned_to_agent' &&
      isAnyAgent
    ) {
      // This transition is allowed
    } else if (
      options?.viaSystem &&
      ((order.current_status === 'confirmed' && newStatus === 'preparing') ||
        ((order.current_status === 'confirmed' ||
          order.current_status === 'preparing') &&
          newStatus === 'ready_for_pickup') ||
        this.isClientConfirmSystemTransition(order.current_status, newStatus) ||
        (options?.viaDisputeResolution === true &&
          order.current_status === 'disputed' &&
          (newStatus === 'complete' || newStatus === 'failed')))
    ) {
      // Cooked-food auto prep / auto-ready, or client-confirm delivery transitions
    } else if (
      this.isCompleteDeliveryTransition(options, order.current_status, newStatus)
    ) {
      // POST /orders/complete-delivery (PIN or overwrite), including while awaiting confirm
    } else if (
      !options?.viaSystem &&
      this.isClientConfirmGatedTransition(order.current_status, newStatus)
    ) {
      throw new HttpException(
        'Delivery confirmation must use mark-delivered, confirm-receipt, report-delivery-problem, client-could-not-confirm, or complete-delivery',
        HttpStatus.BAD_REQUEST
      );
    } else if (newStatus === 'cancelled') {
      this.assertCancelViaDedicatedEndpoint(options?.viaCancelEndpoint);
      this.assertCancelFromExpectedStatus(
        order.current_status,
        options?.expectedFromStatus
      );
    } else if (newStatus === 'confirmed') {
      const replay = this.replaySameStatus(order, newStatus, options);
      if (replay) return replay;
      this.assertConfirmViaDedicatedEndpoint(options?.viaConfirmEndpoint);
      this.assertValidStatusTransition(
        order.current_status,
        newStatus,
        validTransitions
      );
    } else if (
      order.current_status === 'ready_for_pickup' &&
      newStatus === 'failed'
    ) {
      this.assertFailPickupViaDedicatedEndpoint(
        options?.viaFailPickupEndpoint,
        isBusinessOwner
      );
    } else if (
      order.current_status === 'ready_for_pickup' &&
      newStatus === 'complete' &&
      options?.viaCashPickupCompleteEndpoint &&
      isBusinessOwner
    ) {
      // Cash at Pickup completion authorized via POST /orders/:orderId/complete-cash-pickup
    } else if (!validTransitions.includes(newStatus)) {
      const replay = this.replaySameStatus(order, newStatus, options);
      if (replay) return replay;
      this.assertValidStatusTransition(
        order.current_status,
        newStatus,
        validTransitions
      );
    }

    const cashPickup = options?.cashDeliveryPickup;
    if (cashPickup) {
      const previousStatus = order.current_status;
      if (
        newStatus !== 'picked_up' ||
        previousStatus !== 'assigned_to_agent' ||
        order.payment_method !== 'cash_at_delivery' ||
        order.assigned_agent_id !== cashPickup.agentId ||
        user.id !== cashPickup.userId
      ) {
        throw new HttpException(
          'Order status already changed. Please refresh and try again.',
          HttpStatus.CONFLICT
        );
      }
      if (
        order.merchant_cash_paid_by_user_id &&
        order.merchant_cash_paid_by_user_id !== cashPickup.userId
      ) {
        throw cashDeliveryDifferentPayingAgentError();
      }
      const rowFields = `
        affected_rows
        returning {
          id
          order_number
          current_status
          assigned_agent_id
          merchant_cash_paid_at
          merchant_cash_paid_by_user_id
          merchant_cash_amount
          updated_at
        }`;
      const guard = `
        id: { _eq: $orderId }
        current_status: { _eq: assigned_to_agent }
        assigned_agent_id: { _eq: $agentId }
        payment_method: { _eq: "cash_at_delivery" }
        _or: [
          { merchant_cash_paid_by_user_id: { _is_null: true } }
          { merchant_cash_paid_by_user_id: { _eq: $userId } }
        ]`;
      const stamp = !cashPickup.requirePreviousPayment;
      // Hasura runs every root field of a Postgres mutation in one transaction,
      // in order. Both writes require assigned_to_agent, so at most one matches.
      const mutation = `
        mutation CashDeliveryPickup(
          $orderId: uuid!
          $agentId: uuid!
          $userId: uuid!
          ${stamp ? '$at: timestamptz! $amount: numeric!' : ''}
        ) {
          ${
            stamp
              ? `paidNow: update_orders(
            where: {
              ${guard}
              merchant_cash_paid_at: { _is_null: true }
            }
            _set: {
              current_status: picked_up
              merchant_cash_paid_at: $at
              merchant_cash_paid_by_user_id: $userId
              merchant_cash_amount: $amount
              updated_at: "now()"
            }
          ) { ${rowFields} }`
              : ''
          }
          paidBefore: update_orders(
            where: {
              ${guard}
              merchant_cash_paid_at: { _is_null: false }
            }
            _set: {
              current_status: picked_up
              updated_at: "now()"
            }
          ) { ${rowFields} }
        }`;
      type Result = { affected_rows: number; returning: any[] } | null;
      const result = await this.hasuraSystemService.executeMutation<{
        paidNow?: Result;
        paidBefore?: Result;
      }>(mutation, {
        orderId,
        agentId: cashPickup.agentId,
        userId: cashPickup.userId,
        ...(stamp ? { at: cashPickup.at, amount: cashPickup.amount } : {}),
      });
      const nowRows = result?.paidNow?.affected_rows ?? 0;
      const beforeRows = result?.paidBefore?.affected_rows ?? 0;
      if (nowRows + beforeRows !== 1) {
        const fresh = await this.hasuraSystemService.executeQuery(
          `query CashDeliveryPickupState($orderId: uuid!) {
            orders_by_pk(id: $orderId) {
              id
              order_number
              current_status
              assigned_agent_id
              payment_method
              merchant_cash_paid_at
              merchant_cash_paid_by_user_id
              merchant_cash_amount
              updated_at
            }
          }`,
          { orderId }
        );
        const current = fresh?.orders_by_pk;
        if (
          current?.merchant_cash_paid_by_user_id &&
          current.merchant_cash_paid_by_user_id !== cashPickup.userId
        ) {
          throw cashDeliveryDifferentPayingAgentError();
        }
        if (
          current &&
          ['picked_up', 'in_transit', 'out_for_delivery'].includes(
            current.current_status
          ) &&
          current.assigned_agent_id === cashPickup.agentId &&
          current.payment_method === 'cash_at_delivery' &&
          current.merchant_cash_paid_at
        ) {
          options?.onSameStatusReplay?.();
          return current;
        }
        throw new HttpException(
          'Order status already changed. Please refresh and try again.',
          HttpStatus.CONFLICT
        );
      }
      const row =
        nowRows === 1
          ? result.paidNow!.returning[0]
          : result.paidBefore!.returning[0];
      if (nowRows === 1) cashPickup.onPaymentRecorded?.();
      try {
        if (!options?.skipStatusEvent) {
          await this.orderQueueService.sendOrderStatusUpdatedMessage(
            orderId,
            previousStatus,
            newStatus,
            user.id
          );
        }
      } catch (error) {
        this.logger.error(
          'Failed to send order.status.updated message to SQS for order ' +
            orderId +
            ' (' +
            previousStatus +
            ' -> ' +
            newStatus +
            '): ' +
            (error instanceof Error ? error.message : String(error))
        );
      }
      return row;
    }

    const previousStatus = order.current_status;
    if (options?.agentFailDelivery) {
      if (
        newStatus !== 'failed' ||
        previousStatus !== 'out_for_delivery' ||
        order.assigned_agent_id !== options.agentFailDelivery.agentId ||
        (order.payment_method === 'cash_at_delivery' && order.cash_collected_at)
      ) {
        throw new HttpException(
          'Order status already changed. Please refresh and try again.',
          HttpStatus.CONFLICT
        );
      }
    }
    const assignToAgent =
      previousStatus === 'ready_for_pickup' &&
      newStatus === 'assigned_to_agent' &&
      isAnyAgent;
    let agentIdForAssign: string | undefined;
    if (assignToAgent) {
      if (!user.agent?.id) {
        throw new Error('Agent record required to assign order');
      }
      agentIdForAssign = user.agent.id;
    }
    const { mutation: updateOrderMutation, variables: mutationVariables } =
      this.buildConditionalStatusMutation(
        orderId,
        previousStatus,
        newStatus,
        assignToAgent,
        agentIdForAssign,
        newStatus === 'cancelled' ? options?.adminCancelToken : undefined
      );

    const updateResult = await this.hasuraSystemService.executeMutation<{
      update_orders: { affected_rows: number; returning: any[] };
    }>(updateOrderMutation, mutationVariables);

    const batch = updateResult.update_orders;
    const { row: updatedRow, replay } = await this.handleStatusUpdateResult(
      orderId,
      batch?.affected_rows,
      batch?.returning?.[0],
      previousStatus,
      newStatus
    );
    if (replay) {
      // A concurrent request already won this transition and ran (or is
      // running) the side effects. Do not emit them a second time.
      options?.onSameStatusReplay?.();
      return updatedRow;
    }

    try {
      if (!options?.skipStatusEvent) {
        await this.orderQueueService.sendOrderStatusUpdatedMessage(
          orderId,
          previousStatus,
          newStatus,
          user.id
        );
      }
    } catch (error) {
      this.logger.error(
        `Failed to send order.status.updated message to SQS for order ${orderId} (${previousStatus} -> ${newStatus}): ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }

    await this.maybeCreditAgentReferralAfterDelivery(order, newStatus);

    return updatedRow;
  }

  async creditReferralAfterCompletedDelivery(
    agentId?: string | null,
    agentUserId?: string | null
  ): Promise<void> {
    if (!agentId || !agentUserId) return;
    try {
      const country = await this.paymentRoutingService.getUserCountryCode(
        agentUserId
      );
      if (!country) return;
      await this.agentReferralsService.creditAfterFirstDelivery(
        agentId,
        country
      );
    } catch (error: any) {
      this.logger.error(
        `Agent referral credit after delivery failed: ${error.message}`
      );
    }
  }

  private parseStatusUpdateArgs(
    actorOrOptions?: AuthorizedBusinessActor | OrderStatusUpdateOptions,
    explicitOptions?: OrderStatusUpdateOptions
  ): {
    actor?: AuthorizedBusinessActor;
    options?: OrderStatusUpdateOptions;
  } {
    const actor = this.isAuthorizedBusinessActor(actorOrOptions)
      ? actorOrOptions
      : undefined;
    const options =
      explicitOptions ??
      (actor ? undefined : (actorOrOptions as OrderStatusUpdateOptions));
    return { actor, options };
  }

  private async resolveStatusUser(
    actor?: AuthorizedBusinessActor,
    options?: OrderStatusUpdateOptions
  ): Promise<any> {
    if (options?.viaSystem) return { id: 'system' };
    if (actor) {
      return {
        id: actor.userId,
        business: { id: actor.businessId },
        active_persona: 'business',
      };
    }
    return this.hasuraUserService.getUser();
  }

  private isAuthorizedBusinessActor(
    value: AuthorizedBusinessActor | OrderStatusUpdateOptions | undefined
  ): value is AuthorizedBusinessActor {
    return !!value && 'businessId' in value && 'userId' in value;
  }

  private async maybeCreditAgentReferralAfterDelivery(
    order: {
      id?: string;
      business_id?: string;
      assigned_agent_id?: string;
      assigned_agent?: { user_id?: string };
    },
    newStatus: string
  ): Promise<void> {
    if (newStatus !== 'complete' && newStatus !== 'delivered') return;
    await this.creditReferralAfterCompletedDelivery(
      order.assigned_agent_id,
      order.assigned_agent?.user_id
    );
    if (order.id && order.business_id) {
      void this.representativeCompensationService?.evaluateForOrderSafe(
        order.id,
        order.business_id
      );
    }
  }

  private buildConditionalStatusMutation(
    orderId: string,
    previousStatus: string,
    newStatus: string,
    assignToAgent: boolean,
    agentId?: string,
    adminCancelToken?: string
  ): { mutation: string; variables: Record<string, string> } {
    const isCompletionStatus = newStatus === 'complete' || newStatus === 'delivered';
    // delivered → complete: the order may already carry completed_at from the
    // delivered step (or legacy flows). Guarding on completed_at IS NULL would
    // make that valid transition 0 rows → permanent 409. The current_status
    // compare-and-set alone keeps it single-winner; completed_at is preserved
    // and only backfilled when missing (see backfillCompletedAtIfMissing).
    const guardCompletedAt =
      isCompletionStatus && !isDeliveredToComplete(previousStatus, newStatus);
    if (assignToAgent) {
      if (!agentId) {
        throw new Error('Agent id required for assign mutation');
      }
      return {
        mutation: `
        mutation UpdateOrderStatusConditional(
          $orderId: uuid!
          $previousStatus: order_status!
          $newStatus: order_status!
          $agentId: uuid!
        ) {
          update_orders(
            where: {
              id: { _eq: $orderId }
              current_status: { _eq: $previousStatus }
              ${isCompletionStatus ? 'completed_at: { _is_null: true }' : ''}
            }
            _set: {
              current_status: $newStatus
              assigned_agent_id: $agentId
              ${isCompletionStatus ? 'completed_at: "now()"' : ''}
              updated_at: "now()"
            }
          ) {
            affected_rows
            returning {
              id
              order_number
              current_status
              assigned_agent_id
              ${isCompletionStatus ? 'completed_at' : ''}
              updated_at
            }
          }
        }
      `,
        variables: {
          orderId,
          previousStatus,
          newStatus,
          agentId,
        },
      };
    }
    return {
      mutation: `
        mutation UpdateOrderStatusConditional(
          $orderId: uuid!
          $previousStatus: order_status!
          $newStatus: order_status!
          ${adminCancelToken ? '$adminCancelToken: uuid!' : ''}
        ) {
          update_orders(
            where: {
              id: { _eq: $orderId }
              current_status: { _eq: $previousStatus }
              ${guardCompletedAt ? 'completed_at: { _is_null: true }' : ''}
            }
            _set: {
              current_status: $newStatus
              ${adminCancelToken ? 'admin_cancel_token: $adminCancelToken' : ''}
              ${guardCompletedAt ? 'completed_at: "now()"' : ''}
              updated_at: "now()"
            }
          ) {
            affected_rows
            returning {
              id
              order_number
              current_status
              ${isCompletionStatus ? 'completed_at' : ''}
              updated_at
            }
          }
        }
      `,
      variables: {
        orderId,
        previousStatus,
        newStatus,
        ...(adminCancelToken ? { adminCancelToken } : {}),
      },
    };
  }

  private async handleStatusUpdateResult(
    orderId: string,
    affectedRows: number | undefined,
    returnedRow: any,
    previousStatus: string,
    newStatus: string
  ): Promise<{ row: any; replay: boolean }> {
    if (affectedRows === 1) {
      if (
        isDeliveredToComplete(previousStatus, newStatus) &&
        !returnedRow?.completed_at
      ) {
        await this.backfillCompletedAtIfMissing(orderId);
      }
      return { row: returnedRow, replay: false };
    }
    const isCompletionStatus = newStatus === 'complete' || newStatus === 'delivered';
    if (affectedRows === 0 && isCompletionStatus) {
      const current = await this.checkOrderStatus(orderId);
      if (current?.current_status === newStatus && current?.completed_at) {
        this.logger.log(
          `Order ${orderId} already ${newStatus} with completed_at set; concurrent request won, skipping side effects`
        );
        return { row: current, replay: true };
      }
    }
    this.ensureSingleStatusRowUpdated(affectedRows, previousStatus, newStatus);
    return { row: returnedRow, replay: false };
  }

  /** Sets completed_at only when still NULL; never rewrites an existing value. */
  private async backfillCompletedAtIfMissing(orderId: string): Promise<void> {
    await this.hasuraSystemService.executeMutation(
      `
      mutation BackfillOrderCompletedAt($orderId: uuid!) {
        update_orders(
          where: { id: { _eq: $orderId }, completed_at: { _is_null: true } }
          _set: { completed_at: "now()" }
        ) {
          affected_rows
        }
      }
    `,
      { orderId }
    );
  }

  private async checkOrderStatus(orderId: string): Promise<{
    id: string;
    current_status: string;
    completed_at: string | null;
  } | null> {
    const query = `
      query CheckOrderStatus($orderId: uuid!) {
        orders_by_pk(id: $orderId) {
          id
          current_status
          completed_at
        }
      }
    `;
    const result = await this.hasuraSystemService.executeQuery(query, { orderId });
    return result.orders_by_pk;
  }

  private ensureSingleStatusRowUpdated(
    affectedRows: number | undefined,
    previousStatus: string,
    newStatus: string
  ): void {
    if (affectedRows === 1) {
      return;
    }
    this.logger.warn(
      `Conditional order status update affected ${affectedRows ?? 0} row(s): ${previousStatus} → ${newStatus}`
    );
    throw new HttpException(
      'Order status already changed. Please refresh and try again.',
      HttpStatus.CONFLICT
    );
  }

  /**
   * Retry / double-submit of the same status is a no-op (except cancel, which
   * must 409 so only one request runs refund and inventory side effects).
   */
  private replaySameStatus(
    order: {
      id: string;
      current_status: string;
      assigned_agent_id?: string | null;
      payment_method?: string | null;
      merchant_cash_paid_at?: string | null;
      merchant_cash_paid_by_user_id?: string | null;
    },
    newStatus: string,
    options?: OrderStatusUpdateOptions
  ): { id: string; current_status: string } | null {
    if (newStatus === 'cancelled') return null;
    if (order.current_status !== newStatus) return null;
    const cashPickup = options?.cashDeliveryPickup;
    if (cashPickup) {
      if (
        order.merchant_cash_paid_by_user_id &&
        order.merchant_cash_paid_by_user_id !== cashPickup.userId
      ) {
        throw cashDeliveryDifferentPayingAgentError();
      }
      if (
        order.assigned_agent_id !== cashPickup.agentId ||
        order.payment_method !== 'cash_at_delivery' ||
        !order.merchant_cash_paid_at
      ) {
        throw new HttpException(
          'Order status already changed. Please refresh and try again.',
          HttpStatus.CONFLICT
        );
      }
    }
    this.logger.log(`Order ${order.id} already ${newStatus}; skipping transition`);
    options?.onSameStatusReplay?.();
    return order;
  }

  private assertValidStatusTransition(
    currentStatus: string,
    newStatus: string,
    validTransitions: string[]
  ): void {
    if (validTransitions.includes(newStatus)) return;
    throw new HttpException(
      `Invalid status transition from ${currentStatus} to ${newStatus}`,
      HttpStatus.BAD_REQUEST
    );
  }

  /**
   * cancelled → cancelled is never a real transition: a concurrent cancel
   * already won. Also reject when the order moved off the status the caller
   * validated. Losers get 409 with no write, no event and no side effects.
   */
  private assertCancelFromExpectedStatus(
    currentStatus: string,
    expectedFromStatus?: string
  ): void {
    const alreadyCancelled = currentStatus === 'cancelled';
    const moved =
      typeof expectedFromStatus === 'string' &&
      expectedFromStatus.length > 0 &&
      currentStatus !== expectedFromStatus;
    if (!alreadyCancelled && !moved) return;
    this.logger.warn(
      `Cancel rejected: order is ${currentStatus}, expected ${expectedFromStatus ?? 'a cancellable status'}`
    );
    throw new HttpException(
      'Order status already changed. Please refresh and try again.',
      HttpStatus.CONFLICT
    );
  }

  private assertCancelViaDedicatedEndpoint(
    viaCancelEndpoint?: boolean
  ): void {
    if (viaCancelEndpoint) return;
    throw new Error(
      'Cancellations must use POST /orders/cancel so payment release and inventory restore run'
    );
  }

  private assertConfirmViaDedicatedEndpoint(
    viaConfirmEndpoint?: boolean
  ): void {
    if (viaConfirmEndpoint) return;
    throw new Error(
      'Confirmations must use POST /orders/confirm so the payout-phone gate and payment initiation run'
    );
  }

  /** Ready → failed must use POST /orders/:id/fail-pickup (partial refund + tracking). */
  private assertFailPickupViaDedicatedEndpoint(
    viaFailPickupEndpoint: boolean | undefined,
    isBusinessOwner: boolean
  ): void {
    if (viaFailPickupEndpoint && isBusinessOwner) return;
    throw new Error(
      'Fail pickup must use POST /orders/:id/fail-pickup so partial refund and tracking run'
    );
  }

  /**
   * Get valid status transitions based on current status and user type.
   * Cancellation is intentionally omitted — use POST /orders/cancel.
   */
  private getValidStatusTransitions(
    currentStatus: string,
    isBusinessOwner: boolean,
    isAssignedAgent: boolean,
    isClient: boolean,
    fulfillmentMethod?: string
  ): string[] {
    const canReadyForPickup =
      isBusinessOwner && fulfillmentMethod !== 'shipping';
    const transitions: { [key: string]: string[] } = {
      pending_payment: [],
      pending: isBusinessOwner ? ['confirmed'] : [],
      confirmed: canReadyForPickup
        ? ['ready_for_pickup', 'preparing']
        : [],
      preparing: canReadyForPickup ? ['ready_for_pickup'] : [],
      // Pickup completion must go through the pickup completion endpoints so
      // capture/settlement run; the generic status endpoint cannot complete it.
      // Client cancel until agent assignment uses POST /orders/cancel.
      ready_for_pickup: isAssignedAgent ? ['assigned_to_agent'] : [],
      assigned_to_agent: isAssignedAgent ? ['picked_up'] : [],
      picked_up: isAssignedAgent ? ['in_transit', 'out_for_delivery'] : [],
      in_transit: isAssignedAgent ? ['out_for_delivery'] : [],
      out_for_delivery: isAssignedAgent
        ? ['complete', 'failed', 'awaiting_client_confirmation']
        : isClient
          ? ['complete', 'disputed']
          : [],
      awaiting_client_confirmation: isAssignedAgent
        ? ['pending_auto_complete']
        : isClient
          ? ['complete', 'disputed']
          : [],
      pending_auto_complete: isClient ? ['complete', 'disputed'] : [],
      disputed: [],
      shipped: [],
      in_delivery: [],
      delivered: isClient ? ['complete'] : [],
      cancelled: [],
      failed: [],
      refunded: [],
    };

    return transitions[currentStatus] || [];
  }

  private isCompleteDeliveryTransition(
    options: OrderStatusUpdateOptions | undefined,
    currentStatus: string,
    newStatus: string
  ): boolean {
    return (
      !!options?.viaCompleteDelivery &&
      newStatus === 'complete' &&
      this.isClientConfirmFromStatus(currentStatus)
    );
  }

  private isClientConfirmFromStatus(status: string): boolean {
    return (
      status === 'out_for_delivery' ||
      status === 'awaiting_client_confirmation' ||
      status === 'pending_auto_complete'
    );
  }

  /** Status writes that skip settlement, dispute tickets, or the confirm clock. */
  private isClientConfirmGatedTransition(
    currentStatus: string,
    newStatus: string
  ): boolean {
    if (!this.isClientConfirmFromStatus(currentStatus)) return false;
    return (
      newStatus === 'complete' ||
      newStatus === 'disputed' ||
      newStatus === 'awaiting_client_confirmation' ||
      newStatus === 'pending_auto_complete'
    );
  }

  private isClientConfirmSystemTransition(
    currentStatus: string,
    newStatus: string
  ): boolean {
    const fromAwaiting =
      currentStatus === 'awaiting_client_confirmation' &&
      (newStatus === 'pending_auto_complete' ||
        newStatus === 'complete' ||
        newStatus === 'disputed');
    const fromPending =
      currentStatus === 'pending_auto_complete' &&
      (newStatus === 'complete' || newStatus === 'disputed');
    const fromOut =
      currentStatus === 'out_for_delivery' &&
      (newStatus === 'awaiting_client_confirmation' ||
        newStatus === 'complete' ||
        newStatus === 'disputed');
    return fromAwaiting || fromPending || fromOut;
  }

  /**
   * Get order details for notification purposes
   */
  async getOrderDetailsForNotification(
    orderId: string
  ): Promise<NotificationData | null> {
    try {
      // Fetch order with all related data for notifications
      const query = `
        query GetOrderForNotification($orderId: uuid!) {
          orders_by_pk(id: $orderId) {
            id
            order_number
            current_status
            business_location_id
            fulfillment_method
            fulfillment_timing
            payment_timing
            payment_status
            estimated_prep_minutes
            is_cooked_food_pickup
            pay_after_merchant_confirm
            table_label
            eat_in
            subtotal
            base_delivery_fee
            per_km_delivery_fee
            tax_amount
            service_fee
            pricing_version
            merchant_items_subtotal
            item_tax_amount
            commission_tax_amount
            service_fee_tax_amount
            client_charged_total
            tax_snapshot { status total_including_tax captured_total_including_tax }
            business_net_total
            total_amount
            currency
            estimated_delivery_time
            special_instructions
            delivery_time_window_id
            client {
              id
              user {
                id
                first_name
                last_name
                email
                phone_number
                preferred_language
              }
            }
            business {
              name
              is_verified
              user {
                id
                email
                preferred_language
              }
            }
            assigned_agent {
              user {
                id
                first_name
                last_name
                email
                preferred_language
              }
            }
            business_location {
              address {
                address_line_1
                address_line_2
                city
                state
                postal_code
                country
                instructions
              }
            }
            delivery_address {
              address_line_1
              address_line_2
              city
              state
              postal_code
              country
              instructions
            }
            order_items {
              item_name
              quantity
              unit_price
              total_price
              merchant_unit_price
            }
            delivery_time_windows(where: { is_confirmed: { _eq: true } }, limit: 1, order_by: { created_at: desc }) {
              id
              preferred_date
              time_slot_start
              time_slot_end
              special_instructions
              slot {
                slot_name
                slot_type
              }
            }
          }
        }
      `;

      const result = await this.hasuraSystemService.executeQuery(query, {
        orderId,
      });
      const order = result.orders_by_pk;

      if (!order) {
        this.logger.warn(`Order not found for notification: ${orderId}`);
        return null;
      }

      // Format delivery window details if available
      let deliveryTimeWindow: string | undefined;
      if (
        order.delivery_time_windows &&
        order.delivery_time_windows.length > 0
      ) {
        const window = order.delivery_time_windows[0];
        const windowDate = new Date(window.preferred_date);
        const formattedDate = windowDate.toLocaleDateString('en-US', {
          year: 'numeric',
          month: 'long',
          day: 'numeric',
        });
        const formatTime = (time: string) => {
          const [hours, minutes] = time.split(':');
          const hour = parseInt(hours, 10);
          const ampm = hour >= 12 ? 'PM' : 'AM';
          const hour12 = hour % 12 || 12;
          return `${hour12}:${minutes} ${ampm}`;
        };
        const timeRange = `${formatTime(window.time_slot_start)} - ${formatTime(
          window.time_slot_end
        )}`;
        const slotName = window.slot?.slot_name || '';
        deliveryTimeWindow = `${formattedDate}, ${timeRange}${
          slotName ? ` (${slotName})` : ''
        }`;
        if (window.special_instructions) {
          deliveryTimeWindow += ` - ${window.special_instructions}`;
        }
      }

      // Safely extract client information with null checks
      const clientName = order.client?.user
        ? `${order.client.user.first_name || ''} ${
            order.client.user.last_name || ''
          }`.trim() || 'Unknown Client'
        : 'Unknown Client';
      const clientEmail =
        order.client?.user?.email?.trim() || undefined;
      const clientPhone =
        order.client?.user?.phone_number?.trim() || undefined;

      // Safely extract business information with null checks
      const businessName = order.business?.name || 'Unknown Business';
      const businessEmail =
        order.business?.user?.email?.trim() || undefined;
      const businessVerified = order.business?.is_verified || false;

      // Safely extract agent information with null checks
      const agentName = order.assigned_agent?.user
        ? `${order.assigned_agent.user.first_name || ''} ${
            order.assigned_agent.user.last_name || ''
          }`.trim() || undefined
        : undefined;
      const agentEmail = order.assigned_agent?.user?.email;

      return {
        orderId: order.id,
        clientId: order.client?.id,
        clientUserId: order.client?.user?.id ?? undefined,
        businessUserId: order.business?.user?.id ?? undefined,
        businessLocationId: order.business_location_id ?? undefined,
        assignedAgentUserId: order.assigned_agent?.user?.id ?? undefined,
        orderNumber: order.order_number,
        clientName,
        clientEmail,
        clientPhone,
        clientPreferredLanguage: order.client?.user?.preferred_language,
        businessName,
        businessEmail,
        businessPreferredLanguage: order.business?.user?.preferred_language,
        businessVerified,
        agentName,
        agentEmail,
        agentPreferredLanguage: order.assigned_agent?.user?.preferred_language,
        orderStatus: order.current_status,
        orderItems: (order.order_items || []).map((item: any) => ({
          name: item.item_name || 'Unknown Item',
          quantity: item.quantity || 0,
          unitPrice: item.unit_price || 0,
          totalPrice: item.total_price || 0,
          merchantUnitPrice: item.merchant_unit_price != null ? Number(item.merchant_unit_price) : null,
        })),
        subtotal: order.subtotal || 0,
        deliveryFee:
          (order.base_delivery_fee || 0) + (order.per_km_delivery_fee || 0),
        taxAmount: order.tax_amount || 0,
        serviceFee: Number(order.service_fee) || 0,
        pricingVersion: Number(order.pricing_version) || 1,
        merchantItemsSubtotal: order.merchant_items_subtotal != null ? Number(order.merchant_items_subtotal) : null,
        itemTaxAmount: order.item_tax_amount != null ? Number(order.item_tax_amount) : null,
        totalAmount: order.total_amount || 0,
        currency: order.currency || 'USD',
        clientTotals: clientOrderTotals(order as any),
        deliveryAddress: this.formatAddress(
          resolveOrderNotificationAddress(order)
        ),
        estimatedDeliveryTime:
          deliveryTimeWindow || order.estimated_delivery_time,
        specialInstructions: order.special_instructions,
        fulfillmentMethod: (order as any).fulfillment_method ?? 'delivery',
        fulfillmentTiming: (order as any).fulfillment_timing ?? null,
        paymentTiming: (order as any).payment_timing ?? null,
        paymentStatus: (order as any).payment_status ?? null,
        readyInMinutes: (order as any).estimated_prep_minutes ?? null,
        isCookedFoodPickup: (order as any).is_cooked_food_pickup ?? null,
        payAfterMerchantConfirm:
          (order as any).pay_after_merchant_confirm ?? null,
        cancellationFeePercent: await this.unpaidPayAfterFeePercent(order),
        tableLabel: (order as any).table_label ?? null,
        eatIn: (order as any).eat_in ?? null,
      };
    } catch (error: any) {
      this.logger.error(
        `Failed to get order details for notification: ${orderId}`,
        error.stack || error.message
      );
      // Return null instead of throwing to prevent breaking the order status update
      return null;
    }
  }

  private async unpaidPayAfterFeePercent(order: any): Promise<number | undefined> {
    if (order?.pay_after_merchant_confirm !== true) return undefined;
    const payment = String(order.payment_status || '').toLowerCase();
    if (payment === 'paid' || payment === 'authorized') return undefined;
    try {
      const country = normalizeFeeCountryCode(order.business_location?.address?.country);
      const resolved = await resolveFeePercent(
        this.hasuraSystemService,
        CANCELLATION_FEE_PERCENT_KEY,
        country,
        this.logger,
        'cancellation_fee_config_missing',
        `order=${order.id}`
      );
      return resolved.percent;
    } catch (error: any) {
      this.logger.warn(`pay-after fee percent for notify failed: ${error?.message}`);
      return undefined;
    }
  }

  /**
   * Format address fields into a single formatted address string
   */
  private formatAddress(address: any): string {
    if (!address) {
      return '';
    }

    const addressParts = [
      address.address_line_1,
      address.address_line_2,
      address.city,
      address.state,
      address.postal_code,
      address.country,
    ].filter((part) => part && part.trim() !== '');

    return addressParts.join(', ');
  }
}

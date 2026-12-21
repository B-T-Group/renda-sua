import { Inject, Injectable, Logger, forwardRef } from '@nestjs/common';
import type { Request } from 'express';
import type Stripe from 'stripe';
import { AccountsService } from '../accounts/accounts.service';
import type { MobilePaymentTransaction } from '../mobile-payments/mobile-payments-database.service';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { RefundPaymentService } from '../orders/refund-payment.service';
import {
  findPaymentCallbackHandler,
  type PaymentCallbackHandler,
} from '../mobile-payments/payment-callback/payment-callback-handler.interface';
import { PaymentCallbackRegistryService } from '../mobile-payments/payment-callback/payment-callback-registry.service';
import {
  StripePaymentsDatabaseService,
  type StripePaymentTransaction,
} from './stripe-payments-database.service';
import { stripeRefundWalletKey } from './stripe-refund-wallet';
import { StripeService } from './stripe.service';
import { OrderTaxLifecycleService } from '../stripe-tax/order-tax-lifecycle.service';
import { StripeTaxOrderPersistenceService } from '../stripe-tax/stripe-tax-order-persistence.service';

@Injectable()
export class StripePaymentCallbackProcessor {
  private readonly logger = new Logger(StripePaymentCallbackProcessor.name);

  constructor(
    private readonly databaseService: StripePaymentsDatabaseService,
    private readonly accountsService: AccountsService,
    private readonly paymentCallbackRegistry: PaymentCallbackRegistryService,
    private readonly stripeService: StripeService,
    private readonly hasuraSystemService: HasuraSystemService,
    private readonly taxOrderPersistence: StripeTaxOrderPersistenceService,
    private readonly orderTaxLifecycle: OrderTaxLifecycleService,
    @Inject(forwardRef(() => RefundPaymentService))
    private readonly refundPaymentService: RefundPaymentService
  ) {}

  private isManualCapture(tx: StripePaymentTransaction): boolean {
    return tx.capture_method === 'manual';
  }

  /**
   * Boost retry/cancel can mark a row cancelled while Stripe still captures it.
   * Boost success is idempotent (apply the boost, or credit the wallet).
   */
  private isCancelledBoostCapture(tx: StripePaymentTransaction): boolean {
    return tx.payment_entity === 'business_boost' && tx.status === 'cancelled' && !this.isManualCapture(tx);
  }

  private resolveHandlers(): PaymentCallbackHandler[] {
    return this.paymentCallbackRegistry.getHandlers();
  }

  private toCallbackTransaction(
    tx: StripePaymentTransaction
  ): MobilePaymentTransaction {
    const normalizedStatus =
      tx.status === 'authorized' || tx.status === 'capture_pending'
        ? 'pending'
        : tx.status === 'refunded' ||
            tx.status === 'disputed' ||
            tx.status === 'expired'
          ? 'failed'
          : tx.status;
    return {
      id: tx.id,
      reference: tx.reference,
      amount: tx.amount,
      currency: tx.currency,
      description: tx.description ?? '',
      provider: 'stripe',
      payment_method: 'card',
      status: normalizedStatus,
      transaction_id: tx.stripe_payment_intent_id,
      customer_email: tx.customer_email,
      account_id: tx.account_id,
      transaction_type: tx.transaction_type,
      payment_entity: tx.payment_entity,
      entity_id: tx.entity_id,
      created_at: tx.created_at,
      updated_at: tx.updated_at,
    };
  }

  async onCheckoutSessionCompleted(
    session: Stripe.Checkout.Session,
    _req?: Request
  ): Promise<void> {
    const reference = session.client_reference_id || undefined;
    const tx = reference
      ? await this.databaseService.getTransactionByReference(reference)
      : await this.databaseService.getTransactionBySessionId(session.id);
    if (!tx) {
      this.logger.warn(
        `Stripe checkout completed but no transaction for ${
          reference || session.id
        }`
      );
      return;
    }
    const paymentIntentId =
      typeof session.payment_intent === 'string'
        ? session.payment_intent
        : session.payment_intent?.id;
    const lateBoostCapture = this.isCancelledBoostCapture(tx) && session.payment_status === 'paid';
    if (tx.status !== 'pending' && tx.status !== 'authorized' && !lateBoostCapture) {
      this.logger.log(
        `Stripe checkout skipped (already ${tx.status}): ${tx.id}`
      );
      return;
    }

    if (this.isManualCapture(tx)) {
      const pi = paymentIntentId
        ? await this.stripeService.retrievePaymentIntent(paymentIntentId)
        : null;
      if (pi?.status === 'requires_capture') {
        await this.applyAuthorized(tx, paymentIntentId, session);
      } else if (pi?.status === 'succeeded') {
        await this.applyCaptured(tx, paymentIntentId, session);
      }
      return;
    }

    if (session.payment_status !== 'paid') return;
    await this.applyCaptured(tx, paymentIntentId, session);
  }

  async onPaymentIntentAmountCapturableUpdated(
    paymentIntent: Stripe.PaymentIntent,
    _req?: Request
  ): Promise<void> {
    if (paymentIntent.status !== 'requires_capture') return;
    const tx = await this.resolveTransaction(paymentIntent);
    if (!tx || !this.isManualCapture(tx)) return;
    if (tx.status !== 'pending') return;
    await this.applyAuthorized(tx, paymentIntent.id);
  }

  async onPaymentIntentSucceeded(
    paymentIntent: Stripe.PaymentIntent,
    _req?: Request
  ): Promise<void> {
    const tx = await this.resolveTransaction(paymentIntent);
    if (!tx) {
      this.logger.warn(
        `Stripe PaymentIntent succeeded but no transaction for ${paymentIntent.id}`
      );
      return;
    }
    if (tx.stripe_session_id && !this.isManualCapture(tx)) {
      return;
    }
    if (tx.status === 'success') {
      this.logger.log(`Stripe PI skipped (already success): ${tx.id}`);
      // Our own capture marks the row success before this webhook lands, so applyCaptured
      // never runs. Retry the (idempotent) finalization here in case the capture-time attempt
      // failed. A Stripe webhook retry would be dropped as a duplicate event, so a `deferred`
      // outcome is picked up by the reconciler / next refund instead of by throwing here.
      if (tx.payment_entity === 'order' && tx.entity_id) {
        const outcome = await this.orderTaxLifecycle.finalizeAfterCapture({
          orderNumber: tx.entity_id.trim(),
          paymentIntent,
        });
        if (outcome === 'deferred') {
          this.logger.warn(
            `order_tax_finalize_needs_reconcile order=${tx.entity_id.trim()} pi=${paymentIntent.id}`
          );
        }
      }
      return;
    }
    if (this.isManualCapture(tx)) {
      if (tx.status !== 'authorized' && tx.status !== 'capture_pending') {
        this.logger.log(
          `Manual capture PI succeeded but tx status is ${tx.status}: ${tx.id}`
        );
        return;
      }
    } else if (tx.status !== 'pending' && !this.isCancelledBoostCapture(tx)) {
      this.logger.log(
        `Stripe PaymentIntent skipped (already ${tx.status}): ${tx.id}`
      );
      return;
    }
    await this.applyCaptured(tx, paymentIntent.id, undefined, paymentIntent);
  }

  async onPaymentIntentCanceled(
    paymentIntent: Stripe.PaymentIntent,
    _req?: Request
  ): Promise<void> {
    const tx = await this.resolveTransaction(paymentIntent);
    if (!tx) return;
    if (tx.status === 'cancelled' || tx.status === 'expired') {
      return;
    }
    if (!['pending', 'authorized', 'capture_pending'].includes(tx.status)) {
      return;
    }
    const isExpired = paymentIntent.cancellation_reason === 'automatic';
    await this.databaseService.updateTransaction(tx.id, {
      status: isExpired ? 'expired' : 'cancelled',
      stripe_payment_intent_id: paymentIntent.id,
      error_message: isExpired
        ? 'Payment authorization expired'
        : 'Payment authorization cancelled',
    });
    if (tx.payment_entity === 'order' && tx.entity_id) {
      await this.orderTaxLifecycle.voidForOrder(tx.entity_id.trim());
    }
    if (await this.shouldSkipCanceledIntentFailureHandler(tx)) {
      return;
    }
    await this.runHandlerFailure(
      tx,
      isExpired ? 'Payment authorization expired' : 'Payment authorization cancelled'
    );
  }

  private async shouldSkipCanceledIntentFailureHandler(
    tx: StripePaymentTransaction
  ): Promise<boolean> {
    if (tx.payment_entity !== 'order') return false;
    const orderNumber = (tx.entity_id || tx.reference || '').trim();
    if (!orderNumber) return false;
    const query = `
      query OrderCancelState($orderNumber: String!) {
        orders(where: { order_number: { _eq: $orderNumber } }, limit: 1) {
          current_status
          payment_status
        }
      }
    `;
    try {
      const response = await this.hasuraSystemService.executeQuery(query, {
        orderNumber,
      });
      const row = response.orders?.[0];
      if (!row) return false;
      return (
        row.current_status === 'cancelled' || row.payment_status === 'cancelled'
      );
    } catch (error: any) {
      this.logger.warn(
        `Could not load order cancel state for ${orderNumber}: ${error?.message}`
      );
      return false;
    }
  }

  private async resolveTransaction(
    paymentIntent: Stripe.PaymentIntent
  ): Promise<StripePaymentTransaction | null> {
    const reference = paymentIntent.metadata?.reference;
    return reference
      ? await this.databaseService.getTransactionByReference(reference)
      : await this.databaseService.getTransactionByPaymentIntentId(
          paymentIntent.id
        );
  }

  private async applyAuthorized(
    tx: StripePaymentTransaction,
    paymentIntentId: string | undefined,
    checkoutSession?: Stripe.Checkout.Session
  ): Promise<void> {
    if (tx.payment_entity === 'order_cash_reconciliation') {
      return;
    }
    const authorizedAt = new Date().toISOString();
    await this.databaseService.updateTransaction(tx.id, {
      status: 'authorized',
      stripe_payment_intent_id: paymentIntentId,
      authorized_at: authorizedAt,
    });
    this.logger.log(
      `stripe_payment_authorized entity=${tx.payment_entity} ref=${tx.reference} tx=${tx.id}`
    );
    if (tx.payment_entity === 'order') {
      await this.finalizeOrderTaxIfNeeded(tx, checkoutSession);
    }
    await this.runHandlerAuthorized(tx);
  }

  private async applyCaptured(
    tx: StripePaymentTransaction,
    paymentIntentId: string | undefined,
    checkoutSession?: Stripe.Checkout.Session,
    paymentIntent?: Stripe.PaymentIntent
  ): Promise<void> {
    if (tx.payment_entity === 'order_cash_reconciliation') {
      await this.settleCashReconciliation(tx, paymentIntentId);
      return;
    }

    if (
      tx.payment_entity === 'token' ||
      tx.payment_entity === 'reel_ai_token' ||
      tx.payment_entity === 'business_boost'
    ) {
      await this.finalizeTokenPaymentSuccess(tx, paymentIntentId);
      return;
    }

    if (tx.payment_entity === 'claim_order') {
      await this.finalizeClaimCapture(tx);
    }

    const capturedAt = new Date().toISOString();
    await this.databaseService.updateTransaction(tx.id, {
      status: 'success',
      stripe_payment_intent_id: paymentIntentId,
      captured_at: capturedAt,
    });

    if (tx.payment_entity === 'order') {
      await this.finalizeOrderTaxIfNeeded(tx, checkoutSession, paymentIntent);
    }

    if (tx.payment_entity === 'claim_order') return;

    const updatedTx =
      (await this.databaseService.getTransactionById(tx.id)) ?? tx;
    await this.creditWalletIfNeeded(updatedTx);
    await this.runHandlerSuccess(updatedTx);
  }

  /** Credit and assign before success, so a failed claim finalize stays pending. */
  private async finalizeClaimCapture(tx: StripePaymentTransaction): Promise<void> {
    await this.creditWalletIfNeeded(tx);
    await this.runHandlerSuccess(tx);
  }

  private async finalizeTokenPaymentSuccess(
    tx: StripePaymentTransaction,
    paymentIntentId: string | undefined
  ): Promise<void> {
    const handlers = this.resolveHandlers();
    const handler = findPaymentCallbackHandler(handlers, tx.payment_entity);
    if (!handler) {
      throw new Error(
        `No payment callback handler for token entity ${tx.payment_entity}`
      );
    }
    await handler.onPaymentSuccess(this.toCallbackTransaction(tx));
    const capturedAt = new Date().toISOString();
    await this.databaseService.updateTransaction(tx.id, {
      status: 'success',
      stripe_payment_intent_id: paymentIntentId,
      captured_at: capturedAt,
    });
    this.logger.log(
      `Token pack Stripe payment finalized for business ${tx.entity_id} (tx ${tx.id})`
    );
  }

  private async finalizeOrderTaxIfNeeded(
    tx: StripePaymentTransaction,
    checkoutSession?: Stripe.Checkout.Session,
    paymentIntent?: Stripe.PaymentIntent
  ): Promise<void> {
    const orderNumber = (tx.entity_id || '').trim();
    if (!orderNumber) return;

    const session = await this.checkoutSessionForTax(tx, checkoutSession);
    // Hosted Checkout with tax we computed (no automatic_tax): the calculation id is on the
    // session and on its PaymentIntent, and it finalizes exactly like PaymentSheet.
    const sessionCalcId = session?.metadata?.stripe_tax_calculation_id?.trim();
    const taxExpected =
      session?.automatic_tax?.enabled === true ||
      Boolean(sessionCalcId) ||
      Boolean(paymentIntent?.metadata?.stripe_tax_calculation_id?.trim());

    if (!taxExpected) return;

    if (session?.automatic_tax?.enabled) {
      await this.taxOrderPersistence.finalizeFromCheckoutSession(
        orderNumber,
        session,
        tx.id
      );
      return;
    }

    const pi = paymentIntent ?? (sessionCalcId ? this.sessionPaymentIntentRef(session) : undefined);
    if (!pi) return;
    // One finalizer for calculation-based orders (shared with our own capture and the
    // refund/reconcile heal paths). Never rewrites total_amount / tax_amount / tx.amount:
    // the wallet is credited the pre-tax ledger amount and tax stays in the Stripe pool.
    const outcome = await this.orderTaxLifecycle.finalizeAfterCapture({
      orderNumber,
      paymentIntent: pi,
    });
    this.logger.log(`order_tax_finalize_webhook order=${orderNumber} outcome=${outcome}`);
  }

  /** The session's PaymentIntent as an id reference (the finalizer loads it). */
  private sessionPaymentIntentRef(
    session?: Stripe.Checkout.Session
  ): { id: string } | undefined {
    const ref = session?.payment_intent;
    const id = typeof ref === 'string' ? ref : ref?.id;
    return id ? { id } : undefined;
  }

  private async checkoutSessionForTax(
    tx: StripePaymentTransaction,
    checkoutSession?: Stripe.Checkout.Session
  ): Promise<Stripe.Checkout.Session | undefined> {
    if (checkoutSession?.automatic_tax?.enabled) return checkoutSession;
    if (!tx.stripe_session_id) return checkoutSession;
    try {
      const expanded = await this.stripeService.retrieveCheckoutSessionExpanded(
        tx.stripe_session_id
      );
      return expanded ?? checkoutSession;
    } catch (error: any) {
      this.logger.error(
        `Could not load checkout session ${tx.stripe_session_id}: ${error?.message}`
      );
      return checkoutSession;
    }
  }

  /** Contract captures are credited by rental settlement. The reservation fee still credits here. */
  private rentalContractCapture(tx: StripePaymentTransaction): boolean {
    if (tx.payment_entity !== 'rental_booking') return false;
    return !String(tx.entity_id ?? '').startsWith('fee:');
  }

  private async creditWalletIfNeeded(
    tx: StripePaymentTransaction
  ): Promise<void> {
    if (
      !tx.account_id ||
      tx.transaction_type !== 'PAYMENT' ||
      tx.payment_entity === 'token' ||
      tx.payment_entity === 'reel_ai_token' ||
      tx.payment_entity === 'business_boost' ||
      this.rentalContractCapture(tx)
    ) {
      return;
    }
    const result = await this.accountsService.registerDepositIfNotExists({
      accountId: tx.account_id,
      amount: tx.amount,
      memo: `Stripe payment deposit - ${tx.reference}`,
      referenceId: tx.id,
      ...(tx.payment_entity === 'order' || tx.payment_entity === 'claim_order'
        ? { skipCashAdvanceRepayment: true }
        : {}),
    });
    if (!result.success) {
      this.logger.error(
        `Failed to credit account ${tx.account_id}: ${result.error}`
      );
      return;
    }
    if (!result.alreadyExists) {
      this.logger.log(
        `Credited account ${tx.account_id} with ${tx.amount} ${tx.currency}`
      );
    }
  }

  private async runHandlerAuthorized(
    tx: StripePaymentTransaction
  ): Promise<void> {
    try {
      const handlers = this.resolveHandlers();
      const handler = findPaymentCallbackHandler(handlers, tx.payment_entity);
      if (handler?.onPaymentAuthorized) {
        await handler.onPaymentAuthorized(this.toCallbackTransaction(tx));
      }
    } catch (error: any) {
      this.logger.error(
        `Stripe authorization finalize failed for ${tx.id}: ${String(
          error?.message || error
        )}`
      );
      if (tx.payment_entity === 'rental_booking') throw error;
    }
  }

  private async runHandlerSuccess(
    tx: StripePaymentTransaction
  ): Promise<void> {
    try {
      const handlers = this.resolveHandlers();
      const handler = findPaymentCallbackHandler(handlers, tx.payment_entity);
      if (handler) {
        await handler.onPaymentSuccess(this.toCallbackTransaction(tx));
      }
    } catch (error: any) {
      this.logger.error(
        `Stripe payment finalize failed for ${tx.id} entity=${tx.payment_entity} entityId=${tx.entity_id}: ${String(
          error?.message || error
        )}`
      );
      if (tx.payment_entity === 'claim_order' || tx.payment_entity === 'rental_booking') throw error;
    }
  }

  private async settleCashReconciliation(
    tx: StripePaymentTransaction,
    paymentIntentId: string | undefined
  ): Promise<void> {
    const handlers = this.resolveHandlers();
    const handler = findPaymentCallbackHandler(handlers, tx.payment_entity);
    if (!handler) {
      this.logger.warn(
        `No callback handler for cash reconciliation entity ${tx.payment_entity}`
      );
      return;
    }
    await handler.finalizeCashReconciliationAfterPayment(
      this.toCallbackTransaction(tx)
    );
    await this.databaseService.updateTransaction(tx.id, {
      status: 'success',
      stripe_payment_intent_id: paymentIntentId,
    });
    this.logger.log(`Cash reconciliation settled for stripe tx ${tx.id}`);
  }

  async onPaymentFailed(
    paymentIntent: Stripe.PaymentIntent,
    _req?: Request
  ): Promise<void> {
    const tx = await this.resolveTransaction(paymentIntent);
    if (!tx || !['pending', 'authorized', 'capture_pending'].includes(tx.status)) return;
    const message =
      paymentIntent.last_payment_error?.message || 'Payment failed';
    await this.databaseService.updateTransaction(tx.id, {
      status: 'failed',
      stripe_payment_intent_id: paymentIntent.id,
      error_message: message,
    });
    await this.runHandlerFailure(tx, message);
  }

  async onSessionExpired(
    session: Stripe.Checkout.Session,
    _req?: Request
  ): Promise<void> {
    const reference = session.client_reference_id || undefined;
    const tx = reference
      ? await this.databaseService.getTransactionByReference(reference)
      : await this.databaseService.getTransactionBySessionId(session.id);
    if (!tx || tx.status !== 'pending') return;
    await this.databaseService.updateTransaction(tx.id, {
      status: 'cancelled',
      error_message: 'Checkout session expired',
    });
    await this.runHandlerFailure(tx, 'Checkout session expired');
  }

  /**
   * Save Stripe's hosted receipt link on the order (shown as "View Stripe receipt" to the
   * buyer; card orders only, Mobile Money orders never have one). First link wins.
   * Needs the charge.succeeded event enabled on the webhook endpoint.
   */
  async onChargeSucceeded(charge: Stripe.Charge): Promise<void> {
    const receiptUrl = charge.receipt_url;
    const paymentIntentId =
      typeof charge.payment_intent === 'string' ? charge.payment_intent : charge.payment_intent?.id;
    if (!receiptUrl || !paymentIntentId) return;
    const tx = await this.databaseService.getTransactionByPaymentIntentId(paymentIntentId);
    if (!tx || tx.payment_entity !== 'order' || !tx.entity_id) return;
    try {
      await this.hasuraSystemService.executeMutation(
        `mutation SaveStripeReceiptUrl($orderNumber: String!, $url: String!) {
          update_orders(
            where: { order_number: { _eq: $orderNumber }, stripe_receipt_url: { _is_null: true } }
            _set: { stripe_receipt_url: $url }
          ) { affected_rows }
        }`,
        { orderNumber: tx.entity_id.trim(), url: receiptUrl }
      );
    } catch (error: any) {
      this.logger.warn(`stripe_receipt_url_save_failed order=${tx.entity_id} err=${error?.message}`);
    }
  }

  async onChargeRefunded(charge: Stripe.Charge): Promise<void> {
    const paymentIntentId =
      typeof charge.payment_intent === 'string'
        ? charge.payment_intent
        : charge.payment_intent?.id;
    if (!paymentIntentId) return;
    const tx =
      await this.databaseService.getTransactionByPaymentIntentId(
        paymentIntentId
      );
    if (!tx || tx.status === 'refunded') return;

    const refundedMajor = Math.min(
      this.fromStripeMinorUnits(charge.amount_refunded ?? 0, tx.currency),
      tx.amount
    );

    let walletRefundMajor = refundedMajor;
    if (charge.refunds?.data && charge.refunds.data.length > 0) {
      const stripeRefundObj = charge.refunds.data[0];
      const stripeRefundId = stripeRefundObj.id;
      const existingRefund = await this.resolveStripeRefundRecord(
        stripeRefundId,
        stripeRefundObj
      );
      // The card refund can include tax on top of the ledger amount (tax-inclusive refunds);
      // the wallet only ever held the ledger amount, so reverse that part, never more.
      if (existingRefund && existingRefund.amount > 0) {
        walletRefundMajor = Math.min(Number(existingRefund.amount), tx.amount);
      }
      if (existingRefund?.status === 'succeeded') {
        this.logger.log(
          `Refund ${stripeRefundId} already processed, skipping wallet reversal`
        );
        return;
      }
      const refundType =
        existingRefund?.refund_type ??
        stripeRefundObj.metadata?.refundType ??
        null;
      if (this.isPostDeliveryRefundType(refundType)) {
        if (existingRefund) {
          await this.refundPaymentService.completeStripePayment(
            existingRefund.id,
            true
          );
        }
        await this.databaseService.updateTransaction(tx.id, {
          status: charge.refunded ? 'refunded' : tx.status,
          error_message: `Refunded ${refundedMajor} ${tx.currency} via Stripe`,
        });
        return;
      }
    }

    await this.reverseWalletForRefund(tx, walletRefundMajor);
    await this.databaseService.updateTransaction(tx.id, {
      status: 'refunded',
      error_message: `Refunded ${refundedMajor} ${tx.currency} via Stripe`,
    });
    this.logger.log(`Stripe refund recorded for tx ${tx.id}: ${refundedMajor}`);
  }

  private async reverseWalletForRefund(
    tx: StripePaymentTransaction,
    amount: number
  ): Promise<void> {
    if (!tx.account_id || tx.transaction_type !== 'PAYMENT' || amount <= 0) {
      return;
    }
    const result = await this.accountsService.registerTransaction({
      accountId: tx.account_id,
      amount,
      transactionType: 'withdrawal',
      memo: `Stripe refund reversal - ${tx.reference}`,
      referenceId: tx.id,
      idempotencyKey: stripeRefundWalletKey(tx.id),
    });
    if (!result.success) {
      this.logger.error(
        `Failed to reverse wallet for refund ${tx.id}: ${result.error}`
      );
    }
  }

  async onDisputeCreated(dispute: Stripe.Dispute): Promise<void> {
    const paymentIntentId =
      typeof dispute.payment_intent === 'string'
        ? dispute.payment_intent
        : (dispute.payment_intent?.id ?? undefined);
    const tx = paymentIntentId
      ? await this.databaseService.getTransactionByPaymentIntentId(
          paymentIntentId
        )
      : null;
    if (!tx || tx.status === 'disputed' || tx.status === 'refunded') return;
    await this.databaseService.updateTransaction(tx.id, {
      status: 'disputed',
      error_message: `Dispute ${dispute.id} (${dispute.reason}) opened`,
    });
    this.logger.warn(
      `Stripe dispute opened for tx ${tx.id}: ${dispute.id} (${dispute.reason})`
    );
  }

  async onRefundCreated(refund: Stripe.Refund): Promise<void> {
    const paymentIntentId =
      typeof refund.payment_intent === 'string'
        ? refund.payment_intent
        : (refund.payment_intent?.id ?? undefined);

    if (!paymentIntentId || !refund.id) {
      this.logger.warn('Refund created event missing payment_intent or refund id');
      return;
    }

    const existingRefund = await this.databaseService.getRefundByStripeId(refund.id);
    if (existingRefund) {
      this.logger.log(`Refund ${refund.id} already recorded, skipping`);
      return;
    }

    const refundStatus = refund.status === 'succeeded' ? 'succeeded' : 'pending';
    await this.databaseService.updateRefundByStripeId(refund.id, {
      status: refundStatus,
    });

    this.logger.log(
      `Stripe refund created: ${refund.id}, status: ${refundStatus}`
    );
  }

  async onRefundUpdated(refund: Stripe.Refund): Promise<void> {
    const paymentIntentId =
      typeof refund.payment_intent === 'string'
        ? refund.payment_intent
        : (refund.payment_intent?.id ?? undefined);

    if (!paymentIntentId || !refund.id) {
      this.logger.warn('Refund updated event missing payment_intent or refund id');
      return;
    }

    const existingRefund = await this.resolveStripeRefundRecord(refund.id, refund);
    if (!existingRefund) {
      this.logger.warn(`Refund ${refund.id} not found in database`);
      return;
    }

    const refundStatus = refund.status === 'succeeded' ? 'succeeded' : 'failed';
    const failureReason = refund.failure_reason || undefined;

    await this.databaseService.updateRefundByStripeId(refund.id, {
      status: refundStatus,
      failure_reason: failureReason,
    });

    if (refundStatus === 'succeeded') {
      await this.reverseTaxForSucceededRefund(refund);
    }

    if (this.isPostDeliveryRefundType(existingRefund.refund_type)) {
      await this.refundPaymentService.completeStripePayment(
        existingRefund.id,
        refundStatus === 'succeeded',
        failureReason
      );
      return;
    }

    if (refundStatus === 'succeeded') {
      const tx = await this.databaseService.getTransactionByPaymentIntentId(
        paymentIntentId
      );
      if (tx) {
        await this.reverseWalletForRefund(tx, existingRefund.amount);
        this.logger.log(
          `Wallet credited for refund ${refund.id}: ${existingRefund.amount} ${tx.currency}`
        );
      }
    } else if (refundStatus === 'failed') {
      this.logger.warn(
        `Stripe refund failed: ${refund.id}, reason: ${failureReason}`
      );
    }
  }

  /**
   * A refund that was still pending when we created it is reversed in Stripe Tax once
   * it succeeds. Idempotent with the create-time reversal (ledger keyed on refund id).
   */
  private async reverseTaxForSucceededRefund(
    refund: Stripe.Refund
  ): Promise<void> {
    const orderNumber = refund.metadata?.orderNumber?.trim();
    if (!orderNumber || !refund.id) return;
    try {
      await this.orderTaxLifecycle.reverseForRefund({
        orderNumber,
        stripeRefundId: refund.id,
        refundAmountMinor: refund.amount,
      });
    } catch (error: any) {
      this.logger.error(
        `Stripe Tax reversal failed for refund ${refund.id}: ${error?.message}`
      );
    }
  }

  private isPostDeliveryRefundType(refundType: string | null | undefined): boolean {
    return (
      refundType === 'post_delivery_full' ||
      refundType === 'post_delivery_partial' ||
      refundType === 'force_admin'
    );
  }

  private async resolveStripeRefundRecord(
    stripeRefundId: string,
    stripeRefund: Stripe.Refund
  ): Promise<{
    id: string;
    status: string;
    amount: number;
    refund_type: string | null;
    refund_payment_id: string | null;
  } | null> {
    const byStripeId = await this.databaseService.getRefundFullByStripeId(
      stripeRefundId
    );
    if (byStripeId) {
      return byStripeId;
    }
    const refundPaymentId = stripeRefund.metadata?.refundPaymentId;
    if (refundPaymentId) {
      return this.databaseService.getRefundByRefundPaymentId(refundPaymentId);
    }
    return null;
  }

  private fromStripeMinorUnits(minor: number, currency: string): number {
    const zeroDecimal = new Set(['XAF', 'XOF', 'JPY', 'KRW', 'VND', 'CLP']);
    if (zeroDecimal.has(currency.toUpperCase())) {
      return minor;
    }
    return minor / 100;
  }

  private async runHandlerFailure(
    tx: StripePaymentTransaction,
    message: string
  ): Promise<void> {
    try {
      const handlers = this.resolveHandlers();
      const handler = findPaymentCallbackHandler(handlers, tx.payment_entity);
      if (handler) {
        await handler.onPaymentFailure(this.toCallbackTransaction(tx), message);
      }
    } catch (error: any) {
      this.logger.error(
        `Stripe failure side-effect failed for ${tx.id}: ${String(
          error?.message || error
        )}`
      );
    }
  }
}

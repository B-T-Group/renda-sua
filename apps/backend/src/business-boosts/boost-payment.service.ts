import { BadRequestException, HttpException, HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { AccountsService } from '../accounts/accounts.service';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { META_MARKETING_CLIENT, type MetaMarketingClient } from '../meta-marketing/meta-marketing.types';
import { MobilePaymentsDatabaseService } from '../mobile-payments/mobile-payments-database.service';
import { MobilePaymentsService } from '../mobile-payments/mobile-payments.service';
import { PaymentRoutingService } from '../stripe-payments/payment-routing.service';
import { StripeCheckoutService } from '../stripe-payments/stripe-checkout.service';
import { StripePaymentsDatabaseService, type StripePaymentTransaction } from '../stripe-payments/stripe-payments-database.service';
import { StripeService } from '../stripe-payments/stripe.service';
import { BoostMetaService } from './boost-meta.service';
import {
  extendDays,
  minUnspentForChoice,
  paymentMatchesBoost,
  unspentBudgetRefund,
} from './boost-payment.util';
import type { BoostCurrency } from './business-boost-pricing';
import { BOOST_FEE_TAX_INCLUDED } from './business-boost-pricing';
import { BusinessBoostsService } from './business-boosts.service';
import { BoostMerchantNotifyService } from '../notifications/boost-merchant-notify.service';

export type BoostPayMethod = 'wallet' | 'rail';

interface PayBoostRow {
  id: string;
  status: string;
  business_id: string;
  currency: BoostCurrency;
  ad_budget_amount: number | string;
  fee_amount: number | string;
  total_amount: number | string;
  meta_spend_cad: number | string;
  meta_spend_to_date_cad: number | string;
  duration_days: number;
  payment_reference: string | null;
  payment_rail: string | null;
  updated_at: string;
  meta_campaign_id: string | null;
  meta_adset_id: string | null;
  meta_ad_ids: string[] | null;
  refund_amount: number | string | null;
  unspent_choice: string | null;
  ends_at: string | null;
  business: { user_id: string; name: string } | null;
}

/** Statuses that mean this payment reference was already applied to the boost. */
const APPLIED_PAYMENT_STATUSES = [
  'paid',
  'in_review',
  'submitted',
  'in_meta_review',
  'active',
  'completed',
  'rejected',
  'refunded',
];

const CLAIM_REJECT_REFUND_GQL = `
  mutation ClaimRejectRefund($id: uuid!, $amount: numeric!) {
    update_business_boosts(
      where: { id: { _eq: $id }, status: { _eq: "rejected" }, refund_amount: { _is_null: true } }
      _set: { refund_amount: $amount }
    ) { affected_rows }
  }
`;

const RESUBMIT_REJECTED_GQL = `
  mutation ResubmitRejectedBoost($id: uuid!, $set: business_boosts_set_input!) {
    update_business_boosts(
      where: { id: { _eq: $id }, status: { _eq: "rejected" }, refund_amount: { _is_null: true } }
      _set: $set
    ) { affected_rows }
  }
`;

// Uses idx_stripe_payment_transactions_entity_status (payment_entity, entity_id, status).
const BOOST_STRIPE_TXS_GQL = `
  query BoostStripeTransactions($boostId: String!) {
    stripe_payment_transactions(
      where: { payment_entity: { _eq: "business_boost" }, entity_id: { _eq: $boostId } }
      order_by: [{ created_at: desc }]
      limit: 20
    ) {
      id reference amount currency status stripe_session_id stripe_payment_intent_id payment_entity entity_id created_at
    }
  }
`;

// Uses mobile_payment_transactions_entity_created_idx (entity_id, created_at).
const BOOST_MOMO_TXS_GQL = `
  query BoostMobileMoneyTransactions($boostId: String!) {
    mobile_payment_transactions(
      where: { payment_entity: { _eq: "business_boost" }, entity_id: { _eq: $boostId } }
      order_by: [{ created_at: desc }]
      limit: 20
    ) {
      id reference amount currency status payment_entity entity_id
    }
  }
`;

const PAY_BOOST_GQL = `
  query BoostForPayment($id: uuid!) {
    business_boosts_by_pk(id: $id) {
      id status business_id currency ad_budget_amount fee_amount total_amount meta_spend_cad meta_spend_to_date_cad
      duration_days payment_reference payment_rail updated_at meta_campaign_id meta_adset_id meta_ad_ids
      refund_amount unspent_choice ends_at
      business { user_id name }
    }
  }
`;

const SET_BOOST_GQL = `
  mutation SetBoostPayment($id: uuid!, $from: [String!]!, $set: business_boosts_set_input!) {
    update_business_boosts(where: { id: { _eq: $id }, status: { _in: $from } }, _set: $set) { affected_rows }
  }
`;

// Personal Rendasua wallet only (business_location_id IS NULL). Merchants also have
// one earnings account per location; LIMIT 1 without that filter can debit/credit
// store earnings. Same filters as GET_USER_ACCOUNT. currency is currency_enum
// (NODE-NESTJS-4Z: String! fails Hasura validation).
const ACCOUNT_GQL = `
  query BoostWallet($userId: uuid!, $currency: currency_enum!) {
    accounts(
      where: {
        user_id: { _eq: $userId }
        currency: { _eq: $currency }
        business_location_id: { _is_null: true }
        is_active: { _eq: true }
      }
      order_by: { created_at: asc }
      limit: 1
    ) { id }
  }
`;

// Partial idx_business_boosts_live_status does not cover rejected; this scan is small and bounded.
const STALE_REJECTED_GQL = `
  query StaleRejectedBoosts($before: timestamptz!, $limit: Int!) {
    business_boosts(where: { status: { _eq: "rejected" }, rejected_at: { _lt: $before } }, order_by: [{ rejected_at: asc }], limit: $limit) { id }
  }
`;

/** Abandoned checkout / MoMo prompt: a new attempt is allowed after this. */
export const BOOST_PAYMENT_RETRY_AFTER_MS = 30 * 60 * 1000;
/**
 * A Stripe row is inserted before its Checkout session or PaymentIntent id is saved.
 * Cancelling it in that window drops a capture: the success webhook ignores `cancelled`.
 */
export const BOOST_STRIPE_ATTEMPT_UNCONFIRMED_MS = 60 * 1000;
/** A rejected boost the business does not fix is refunded in full after this. */
export const BOOST_REJECTED_AUTO_REFUND_DAYS = 7;

/**
 * MONEY (held for Samuel's review). Boost payment on Mobile Money, Stripe or wallet (same
 * pattern as AI reel token packs), payment callbacks, refunds to the Rendasua wallet, the
 * unspent extend-or-wallet choice, and activation on Meta (the only call that starts spend).
 *
 * Ledger: rail payments (MoMo/Stripe) never touch the wallet (like token packs); a wallet
 * payment is one idempotent "payment" debit; refunds are idempotent wallet deposits with
 * skipCashAdvanceRepayment. Every money move is keyed on the boost id.
 */
@Injectable()
export class BoostPaymentService {
  private readonly logger = new Logger(BoostPaymentService.name);

  constructor(
    private readonly hasura: HasuraSystemService,
    private readonly boosts: BusinessBoostsService,
    private readonly boostMeta: BoostMetaService,
    @Inject(META_MARKETING_CLIENT) private readonly meta: MetaMarketingClient,
    private readonly accounts: AccountsService,
    private readonly paymentRouting: PaymentRoutingService,
    private readonly stripeCheckout: StripeCheckoutService,
    private readonly stripeDb: StripePaymentsDatabaseService,
    private readonly stripeService: StripeService,
    private readonly mobilePayments: MobilePaymentsService,
    private readonly mobilePaymentsDb: MobilePaymentsDatabaseService,
    private readonly boostNotify: BoostMerchantNotifyService
  ) {}

  async loadBoost(boostId: string): Promise<PayBoostRow> {
    const res = await this.hasura.executeQuery<{ business_boosts_by_pk: PayBoostRow | null }>(PAY_BOOST_GQL, { id: boostId });
    const boost = res?.business_boosts_by_pk;
    if (!boost) throw new BadRequestException('Boost not found');
    return boost;
  }

  // ---------- Pay ----------

  async initiatePayment(params: {
    businessId: string;
    userId: string;
    boostId: string;
    method: BoostPayMethod;
    phoneNumber?: string;
    email?: string | null;
    stripePaymentMethod?: 'checkout' | 'payment_sheet';
  }) {
    const boost = await this.loadBoost(params.boostId);
    if (boost.business_id !== params.businessId) throw new HttpException('Not your boost', HttpStatus.FORBIDDEN);
    const retryable =
      boost.status === 'pending_payment' && Date.now() - new Date(boost.updated_at).getTime() > BOOST_PAYMENT_RETRY_AFTER_MS;
    // Stripe: a boost still awaiting payment can be paid again right away (e.g. the PaymentSheet
    // was dismissed, or the app came back from the browser). Earlier open Stripe attempts are
    // closed first so only one attempt can be paid.
    const stripeRetry =
      boost.status === 'pending_payment' &&
      params.method === 'rail' &&
      boost.payment_rail === 'stripe' &&
      (await this.paymentRouting.resolveRailForBusiness(params.businessId)) === 'stripe';
    if (boost.status !== 'draft' && !retryable && !stripeRetry) throw new BadRequestException(`Boost is ${boost.status}`);
    const total = Number(boost.total_amount);
    const fromStatuses = boost.status === 'pending_payment' ? ['pending_payment'] : ['draft'];
    // Earlier Stripe / Mobile Money attempts are settled before a new attempt (wallet included).
    // If that rail already paid, the boost is marked paid and the wallet is not debited.
    if (boost.status === 'pending_payment') {
      const settled = await this.settleEarlierAttempts(boost);
      if (settled) return settled;
    }
    // Earlier successful payments are settled above; only a new charge needs eligibility.
    await this.boosts.assertEligible(params.businessId);
    if (params.method === 'wallet') return this.payFromWallet(boost, total, fromStatuses);

    const rail = await this.paymentRouting.resolveRailForBusiness(params.businessId);
    await this.claimForPayment(boost.id, fromStatuses, { payment_rail: rail === 'stripe' ? 'stripe' : 'mobile_money', payment_reference: null });
    try {
      if (rail === 'stripe') {
        return await this.startStripe(boost, total, params.email, params.stripePaymentMethod);
      }
      // The business owner's id sets the default phone country, so a superuser paying on behalf
      // of a business gets the same Mobile Money behaviour as the business itself.
      return await this.startMobileMoney(boost, total, boost.business?.user_id ?? params.userId, params.phoneNumber, params.email);
    } catch (error) {
      await this.boosts.transition(boost.id, 'draft', { payment_reference: null }, 'pending_payment');
      throw error;
    }
  }

  private async claimForPayment(boostId: string, from: string[], set: Record<string, unknown>) {
    const res = await this.hasura.executeMutation<{ update_business_boosts: { affected_rows: number } }>(SET_BOOST_GQL, {
      id: boostId,
      from,
      set: { ...set, status: 'pending_payment' },
    });
    if ((res?.update_business_boosts?.affected_rows ?? 0) === 0) throw new BadRequestException('Boost payment already started');
  }

  private async payFromWallet(boost: PayBoostRow, total: number, fromStatuses: string[]) {
    const accountId = await this.walletAccountId(boost);
    await this.claimForPayment(boost.id, fromStatuses, { payment_rail: 'wallet', payment_reference: `wallet:${boost.id}` });
    const debit = await this.accounts.registerPaymentIfNotExists({
      accountId,
      amount: total,
      referenceId: boost.id,
      memo: `Boost ad ${boost.id} (budget ${boost.ad_budget_amount} + fee ${boost.fee_amount} ${boost.currency}, fee tax included)`,
      idempotencyKey: `boost-wallet-pay:${boost.id}`,
    });
    if (!debit.success) {
      await this.boosts.transition(boost.id, 'draft', { payment_rail: null, payment_reference: null }, 'pending_payment');
      throw new BadRequestException(debit.error || 'Wallet payment failed (insufficient balance?)');
    }
    if (await this.markPaid(boost.id, 'wallet')) {
      return { success: true, payment_rail: 'wallet' as const, paymentPending: false, amount: total, currency: boost.currency, fee_tax_included: BOOST_FEE_TAX_INCLUDED };
    }
    return this.recoverLostWalletClaim(boost, accountId, total);
  }

  private async startStripe(boost: PayBoostRow, total: number, email?: string | null, method?: 'checkout' | 'payment_sheet') {
    const description = `Rendasua boost ad (${boost.duration_days} days)`;
    const common = {
      amount: total,
      currency: boost.currency,
      description,
      paymentEntity: 'business_boost' as const,
      entityId: boost.id,
      customerEmail: email ?? undefined,
      captureMethod: 'automatic' as const,
    };
    if (method === 'payment_sheet') {
      const intent = await this.stripeCheckout.createPaymentIntent(common);
      if (!intent.clientSecret) throw new HttpException('Failed to create Stripe PaymentIntent', HttpStatus.BAD_GATEWAY);
      await this.setReference(boost.id, intent.reference);
      return {
        success: true,
        payment_rail: 'stripe' as const,
        payment_method: 'payment_sheet' as const,
        reference: intent.reference,
        payment_reference: intent.reference,
        payment_intent_client_secret: intent.clientSecret,
        // Same shape as orders, so the app can reuse its PaymentSheet flow.
        payment_transaction: { success: true, transaction_id: intent.transactionId, message: 'Awaiting Stripe payment', mode: 'stripe' as const },
        paymentPending: true,
        amount: total,
        currency: boost.currency,
        fee_tax_included: BOOST_FEE_TAX_INCLUDED,
      };
    }
    const checkout = await this.stripeCheckout.createCheckout(common);
    await this.setReference(boost.id, checkout.reference);
    return { success: true, payment_rail: 'stripe' as const, payment_method: 'checkout' as const, reference: checkout.reference, paymentUrl: checkout.paymentUrl, paymentPending: true, amount: total, currency: boost.currency, fee_tax_included: BOOST_FEE_TAX_INCLUDED };
  }

  private async startMobileMoney(boost: PayBoostRow, total: number, userId: string, phoneNumber?: string, email?: string | null) {
    const phone = (phoneNumber || '').trim();
    if (!phone) throw new BadRequestException('Phone number is required for mobile money payment');
    if (boost.currency !== 'XAF') throw new BadRequestException('Mobile money payments are only supported for XAF currency');
    const reference = `RBO-${boost.id.replace(/-/g, '').slice(0, 8)}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const provider = this.mobilePayments.getProvider(phone);
    const description = `Rendasua boost ${boost.duration_days}d`;
    const tx = await this.mobilePaymentsDb.createTransaction({
      reference,
      amount: total,
      currency: boost.currency,
      description,
      provider,
      payment_method: 'mobile_money',
      customer_phone: phone,
      ...(email ? { customer_email: email } : {}),
      transaction_type: 'PAYMENT',
      payment_entity: 'business_boost',
      entity_id: boost.id,
    });
    await this.setReference(boost.id, reference);
    const response = await this.mobilePayments.initiatePayment(
      { amount: total, currency: boost.currency, description, customerPhone: phone, provider, ownerCharge: 'CUSTOMER' as const, transactionType: 'PAYMENT' as const },
      reference,
      userId
    );
    if (response.success && response.transactionId) {
      await this.mobilePaymentsDb.updateTransaction(tx.id, { transaction_id: response.transactionId });
      if (response.transactionId.startsWith('mock-')) {
        await this.mobilePayments.scheduleMockCallback(response.transactionId, reference);
      }
    } else if (!response.success) {
      await this.mobilePaymentsDb.updateTransaction(tx.id, { status: 'failed', error_message: response.message, error_code: response.errorCode });
      throw new HttpException(response.message || 'Failed to initiate payment', HttpStatus.BAD_REQUEST);
    }
    return { success: true, payment_rail: 'mobile_money' as const, paymentPending: true, reference, amount: total, currency: boost.currency, fee_tax_included: BOOST_FEE_TAX_INCLUDED };
  }

  private async setReference(boostId: string, reference: string) {
    await this.hasura.executeMutation(SET_BOOST_GQL, { id: boostId, from: ['pending_payment'], set: { payment_reference: reference } });
  }

  /** pending_payment → paid → in_review (ops queue). Idempotent. */
  private async markPaid(boostId: string, rail: string, reference?: string | null): Promise<boolean> {
    const paid = await this.boosts.transition(
      boostId,
      'paid',
      { payment_rail: rail, ...(reference ? { payment_reference: reference } : {}) },
      'pending_payment'
    );
    if (paid) {
      await this.boosts.transition(boostId, 'in_review', {}, 'paid');
      // Superuser-created boost for another business: tell the business it is a gift (never throws).
      await this.boostNotify.notifyGiftedIfCreatedBySuperuser(boostId).catch(() => undefined);
    }
    return paid;
  }


  /**
   * A concurrent Mobile Money (or Stripe) callback won `pending_payment → paid`, or the business
   * cancelled the boost, after the wallet debit. Put the wallet money back unless this debit is the
   * payment that already counted. If the boost was not paid at all (e.g. cancelled), the caller gets
   * an error instead of an `already_paid` response.
   */
  private async recoverLostWalletClaim(boost: PayBoostRow, accountId: string, total: number) {
    const fresh = await this.loadBoost(boost.id);
    // Only the wallet payment that actually moved the boost on counts. A concurrent cancel leaves
    // payment_rail = 'wallet' on a cancelled boost, so the rail alone must not count as paid.
    if (this.paymentAlreadyCounted(fresh, `wallet:${boost.id}`)) {
      return this.alreadyPaidResponse(fresh);
    }
    if (fresh.status === 'pending_payment') {
      throw new Error(`Boost ${boost.id} wallet paid claim lost; will retry`);
    }
    await this.reverseOrphanWalletDebit(boost, accountId, total, fresh.payment_rail);
    if (!APPLIED_PAYMENT_STATUSES.includes(fresh.status)) {
      throw new BadRequestException(`Boost is ${fresh.status}; your wallet payment was refunded`);
    }
    return this.alreadyPaidResponse(fresh);
  }

  private async reverseOrphanWalletDebit(
    boost: PayBoostRow,
    accountId: string,
    total: number,
    winningRail: string | null
  ): Promise<void> {
    const reversed = await this.accounts.registerTransaction({
      accountId,
      amount: total,
      transactionType: 'refund',
      referenceId: boost.id,
      memo: `Boost wallet debit reversed (boost ${boost.id} paid on ${winningRail ?? 'another rail'})`,
      skipCashAdvanceRepayment: true,
      idempotencyKey: `boost-wallet-pay-reverse:${boost.id}`,
    });
    if (!reversed.success) {
      throw new Error(`Could not reverse wallet debit for ${boost.id}: ${reversed.error}`);
    }
  }

  // ---------- Stripe attempts (PaymentSheet / Checkout) ----------

  private async settleEarlierAttempts(boost: PayBoostRow): Promise<Record<string, unknown> | null> {
    if (boost.payment_rail === 'stripe') return this.settleOrCloseStripeAttempts(boost);
    if (boost.payment_rail === 'mobile_money') return this.settlePaidMobileMoneyAttempts(boost);
    return null;
  }

  private async listStripeAttempts(boostId: string): Promise<StripePaymentTransaction[]> {
    const res = await this.hasura.executeQuery<{ stripe_payment_transactions: StripePaymentTransaction[] }>(BOOST_STRIPE_TXS_GQL, {
      boostId,
    });
    return res?.stripe_payment_transactions ?? [];
  }

  /**
   * Looks at every Stripe attempt of the boost. If one is already paid on Stripe (webhook late or
   * missed), applies it and returns the "paid" response. Otherwise closes every open attempt
   * (expires Checkout sessions, cancels PaymentIntents) so an old link or sheet can't be paid after
   * a new attempt starts or after the boost is cancelled. Throws if Stripe can't confirm the state,
   * so we never open a second payable attempt next to an unknown one.
   */
  private async settleOrCloseStripeAttempts(boost: PayBoostRow): Promise<Record<string, unknown> | null> {
    const attempts = await this.listStripeAttempts(boost.id);
    for (const tx of attempts) {
      if (tx.status === 'success') {
        await this.processPaymentSuccess({ id: tx.id, entity_id: boost.id, reference: tx.reference, amount: Number(tx.amount), currency: tx.currency });
        return this.alreadyPaidResponse(boost);
      }
    }
    for (const tx of attempts) {
      if (tx.status !== 'pending') continue;
      const outcome = await this.closeStripeAttempt(tx, 'Closed by a new boost payment attempt or boost cancellation');
      if (outcome === 'processing') {
        throw new HttpException('Your card payment is still processing. Please wait a moment.', HttpStatus.CONFLICT);
      }
      if (outcome === 'paid') {
        await this.processPaymentSuccess({ id: tx.id, entity_id: boost.id, reference: tx.reference, amount: Number(tx.amount), currency: tx.currency });
        return this.alreadyPaidResponse(boost);
      }
    }
    return null;
  }

  private async alreadyPaidResponse(boost: PayBoostRow) {
    const fresh = await this.loadBoost(boost.id);
    const rail = fresh.payment_rail === 'wallet' ? 'wallet' : fresh.payment_rail === 'stripe' ? 'stripe' : 'mobile_money';
    return {
      success: true,
      payment_rail: rail,
      paymentPending: false,
      already_paid: true,
      status: fresh.status,
      amount: Number(boost.total_amount),
      currency: boost.currency,
      fee_tax_included: BOOST_FEE_TAX_INCLUDED,
    };
  }

  /**
   * A Mobile Money prompt cannot be expired the way a Checkout session can. If our row already
   * shows success (late webhook), apply it and do not debit the wallet or start a second prompt.
   */
  private async settlePaidMobileMoneyAttempts(boost: PayBoostRow): Promise<Record<string, unknown> | null> {
    const paid = await this.findSuccessfulMobileMoneyAttempt(boost.id);
    if (!paid) return null;
    await this.processPaymentSuccess({
      id: paid.id,
      entity_id: paid.entity_id ?? boost.id,
      reference: paid.reference,
      amount: Number(paid.amount),
      currency: paid.currency,
    });
    return this.alreadyPaidResponse(boost);
  }

  private async findSuccessfulMobileMoneyAttempt(boostId: string) {
    const res = await this.hasura.executeQuery<{
      mobile_payment_transactions: Array<{
        id: string;
        reference: string | null;
        amount: number | string;
        currency: string;
        status: string;
        entity_id: string | null;
      }>;
    }>(BOOST_MOMO_TXS_GQL, { boostId });
    return (res?.mobile_payment_transactions ?? []).find((tx) => tx.status === 'success') ?? null;
  }

  /** Returns 'paid' when the attempt was actually paid, 'processing' for a delayed payment still
   * settling, 'closed' when closed. Never marks a row cancelled until Stripe confirms it is not paid.
   */
  private async closeStripeAttempt(tx: StripePaymentTransaction, reason: string): Promise<'paid' | 'processing' | 'closed'> {
    if (!tx.stripe_session_id && !tx.stripe_payment_intent_id) return this.closeAttemptWithNoStripeId(tx, reason);
    try {
      const outcome = await this.expireOrCancelStripeAttempt(tx);
      if (outcome !== 'closed') return outcome;
    } catch (error: unknown) {
      if (await this.stripeAttemptPaidNow(tx).catch(() => false)) return 'paid';
      this.logger.warn(`Could not close Stripe attempt ${tx.reference} for boost ${tx.entity_id}: ${(error as Error)?.message}`);
      throw new HttpException('Could not close the previous card payment. Please try again.', HttpStatus.BAD_GATEWAY);
    }
    if (await this.stripeAttemptPaidOrThrow(tx)) return 'paid';
    return this.markStripeAttemptCancelled(tx, reason);
  }

  /** In-flight create has no Stripe id yet. An old row never got one, so nothing can capture it. */
  private async closeAttemptWithNoStripeId(tx: StripePaymentTransaction, reason: string): Promise<'closed'> {
    const created = new Date(tx.created_at).getTime();
    const unconfirmed = !Number.isFinite(created) || Date.now() - created < BOOST_STRIPE_ATTEMPT_UNCONFIRMED_MS;
    if (unconfirmed) {
      throw new HttpException('Your card payment is still processing. Please wait a moment.', HttpStatus.CONFLICT);
    }
    return this.markStripeAttemptCancelled(tx, reason);
  }

  private async expireOrCancelStripeAttempt(tx: StripePaymentTransaction): Promise<'paid' | 'processing' | 'closed'> {
    if (tx.stripe_session_id) return this.expireCheckoutAttempt(tx.stripe_session_id);
    return this.cancelPaymentIntentAttempt(tx);
  }

  private async expireCheckoutAttempt(sessionId: string): Promise<'paid' | 'processing' | 'closed'> {
    const session = await this.stripeService.retrieveCheckoutSession(sessionId);
    if (session.payment_status === 'paid') return 'paid';
    // Completed but unpaid = a delayed method (Checkout offers Klarna) still processing.
    if (session.status === 'complete') return 'processing';
    if (session.status === 'open') await this.stripeService.expireCheckoutSession(sessionId);
    return 'closed';
  }

  private async cancelPaymentIntentAttempt(tx: StripePaymentTransaction): Promise<'paid' | 'processing' | 'closed'> {
    const paymentIntentId = tx.stripe_payment_intent_id;
    if (!paymentIntentId) return 'closed';
    const pi = await this.stripeService.retrievePaymentIntent(paymentIntentId);
    if (pi.status === 'succeeded') return 'paid';
    if (pi.status === 'processing') return 'processing';
    if (pi.status !== 'canceled') {
      await this.stripeService.cancelPaymentIntent(paymentIntentId, `boost_cancel_pi_${tx.reference}`);
    }
    return 'closed';
  }

  /** True when a follow-up read shows the attempt was paid. Throws if Stripe cannot be read. */
  private async stripeAttemptPaidOrThrow(tx: StripePaymentTransaction): Promise<boolean> {
    try {
      return await this.stripeAttemptPaidNow(tx);
    } catch (error: unknown) {
      this.logger.warn(`Could not re-read Stripe attempt ${tx.reference}: ${(error as Error)?.message}`);
      throw new HttpException('Could not close the previous card payment. Please try again.', HttpStatus.BAD_GATEWAY);
    }
  }

  private async markStripeAttemptCancelled(tx: StripePaymentTransaction, reason: string): Promise<'closed'> {
    await this.stripeDb.updateTransaction(tx.id, { status: 'cancelled', error_message: reason });
    return 'closed';
  }

  /**
   * After cancel: close open attempts. An attempt already paid or still processing is left pending
   * so its webhook credits the business wallet (never re-activates the boost).
   */
  private async closeStripeAttemptsAfterCancel(boost: PayBoostRow): Promise<void> {
    for (const tx of await this.listStripeAttempts(boost.id)) {
      if (tx.status !== 'pending') continue;
      await this.closeStripeAttempt(tx, 'Boost cancelled by the business');
    }
  }

  private async stripeAttemptPaidNow(tx: StripePaymentTransaction): Promise<boolean> {
    if (tx.stripe_session_id) {
      const session = await this.stripeService.retrieveCheckoutSession(tx.stripe_session_id);
      return session.payment_status === 'paid';
    }
    if (tx.stripe_payment_intent_id) {
      const pi = await this.stripeService.retrievePaymentIntent(tx.stripe_payment_intent_id);
      return pi.status === 'succeeded';
    }
    return false;
  }

  // ---------- Cancel (draft / awaiting payment) ----------

  /**
   * Business cancels a boost that is still a draft or awaiting payment. Open Stripe attempts are
   * closed first; if one turns out to be paid, the boost is marked paid instead of cancelled.
   * The status change is atomic (draft|pending_payment → cancelled), and a payment that lands
   * after the cancel is credited to the business wallet by processPaymentSuccess, never applied
   * to the cancelled boost. Nothing is deleted, so payment history stays auditable.
   */
  async cancelUnpaidBoost(boostId: string, businessId: string) {
    const boost = await this.loadBoost(boostId);
    if (boost.business_id !== businessId) throw new HttpException('Not your boost', HttpStatus.FORBIDDEN);
    if (boost.status === 'cancelled') return { status: 'cancelled' as const, already_cancelled: true };
    if (boost.status !== 'draft' && boost.status !== 'pending_payment') {
      throw new BadRequestException(`Only draft or awaiting-payment boosts can be cancelled (boost is ${boost.status})`);
    }
    if (boost.status === 'pending_payment' && boost.payment_rail === 'stripe') {
      const settled = await this.settleOrCloseStripeAttempts(boost);
      if (settled) throw new BadRequestException('This boost has already been paid and can no longer be cancelled');
    } else if (boost.status === 'draft' && boost.payment_rail === 'stripe') {
      // A failed card attempt sends the boost back to draft; close anything still open on Stripe.
      await this.closeStripeAttemptsAfterCancel(boost);
    }
    const moved =
      (await this.boosts.transition(boost.id, 'cancelled', {}, 'draft')) ||
      (await this.boosts.transition(boost.id, 'cancelled', {}, 'pending_payment'));
    if (!moved) {
      const fresh = await this.loadBoost(boost.id);
      if (fresh.status === 'cancelled') return { status: 'cancelled' as const, already_cancelled: true };
      throw new BadRequestException(`Only draft or awaiting-payment boosts can be cancelled (boost is ${fresh.status})`);
    }
    // Close again after the status change, in case an attempt was created concurrently. Once the
    // boost is cancelled, /pay can no longer claim it, so no new attempt can start after this.
    // A payment that still lands (e.g. a Mobile Money prompt approved later) is credited to the
    // business wallet by processPaymentSuccess, never applied to the cancelled boost.
    let stripeClosed = true;
    const fresh = await this.loadBoost(boost.id);
    if (fresh.payment_rail === 'stripe' || boost.payment_rail === 'stripe') {
      try {
        await this.closeStripeAttemptsAfterCancel(fresh);
      } catch (e: unknown) {
        stripeClosed = false;
        this.logger.warn(`Boost ${boost.id} cancelled but closing Stripe attempts failed: ${(e as Error)?.message}`);
      }
    }
    return { status: 'cancelled' as const, stripe_attempts_closed: stripeClosed };
  }

  // ---------- Callbacks (MoMo + Stripe, via the payment callback registry) ----------

  async processPaymentSuccess(tx: { id?: string; entity_id?: string | null; reference?: string | null; amount: number; currency: string; provider?: string }): Promise<void> {
    const boostId = tx.entity_id;
    if (!boostId) throw new Error('Boost payment missing boost id (entity_id)');
    let boost = await this.loadBoost(boostId);
    const matches = paymentMatchesBoost({ amount: Number(tx.amount), currency: tx.currency, total: Number(boost.total_amount), boostCurrency: boost.currency });
    if (boost.status === 'pending_payment' && matches) {
      const rail = boost.payment_rail === 'stripe' ? 'stripe' : 'mobile_money';
      if (await this.markPaid(boost.id, rail, tx.reference)) {
        this.logger.log(`Boost ${boost.id} paid (${rail}, ref ${tx.reference}); queued for ops review`);
        return;
      }
      // The status CAS lost. Reload: the winner's write is committed, so a stale
      // pending_payment row must not also credit this same payment to the wallet.
      boost = await this.loadBoost(boostId);
      if (this.paymentAlreadyCounted(boost, tx.reference)) return;
      if (boost.status === 'pending_payment') {
        throw new Error(`Boost ${boost.id} payment claim lost; will retry`);
      }
    }
    if (this.paymentAlreadyCounted(boost, tx.reference)) return;
    await this.creditUnappliedPayment(boost, tx);
  }

  /** Replay of the payment that already moved the boost (same reference, including both null). */
  private paymentAlreadyCounted(boost: PayBoostRow, reference?: string | null): boolean {
    if (!APPLIED_PAYMENT_STATUSES.includes(boost.status)) return false;
    if (!reference) return boost.payment_reference == null;
    return boost.payment_reference === reference;
  }

  private async creditUnappliedPayment(
    boost: PayBoostRow,
    tx: { id?: string; reference?: string | null; amount: number; currency: string }
  ): Promise<void> {
    if (!tx.id) throw new Error(`Unmatched boost payment for ${boost.id} without a transaction id`);
    const accountId = await this.walletAccountId(boost, tx.currency);
    const credit = await this.accounts.registerDepositIfNotExists({
      accountId,
      amount: Number(tx.amount),
      referenceId: tx.id,
      memo: `Boost payment not applied (boost ${boost.id}, ref ${tx.reference}) — credited to wallet`,
      skipCashAdvanceRepayment: true,
      idempotencyKey: `boost-unapplied:${tx.id}`,
    });
    if (!credit.success) throw new Error(`Could not credit unapplied boost payment ${tx.id}: ${credit.error}`);
    this.logger.warn(`Boost ${boost.id}: payment ${tx.reference} not applied (status ${boost.status}); credited ${tx.amount} ${tx.currency} to wallet`);
  }

  async processPaymentFailure(tx: { entity_id?: string | null; reference?: string | null }, message: string): Promise<void> {
    if (!tx.entity_id) return;
    const boost = await this.loadBoost(tx.entity_id);
    if (boost.status === 'pending_payment' && boost.payment_reference === tx.reference) {
      await this.boosts.transition(boost.id, 'draft', { payment_reference: null }, 'pending_payment');
    }
    this.logger.log(`Boost ${tx.entity_id} payment failed: ${message}`);
  }

  // ---------- Refunds ----------

  /** Rejected and not fixed: full refund (budget + fee) to the wallet. */
  async refundRejected(boostId: string, businessId?: string): Promise<{ refunded: number; fee_tax_included: true }> {
    const boost = await this.loadBoost(boostId);
    if (businessId && boost.business_id !== businessId) throw new HttpException('Not your boost', HttpStatus.FORBIDDEN);
    if (boost.status === 'refunded' && !boost.unspent_choice) return this.finishRejectedRefund(boost);
    if (boost.status !== 'rejected') throw new BadRequestException('Only rejected boosts get a full refund');
    const amount = Number(boost.refund_amount ?? boost.total_amount);
    if (boost.refund_amount == null) {
      const claimed = await this.claimRejectRefund(boost.id, amount);
      if (!claimed) throw new BadRequestException('Boost is no longer rejected');
    }
    return this.finishRejectedRefund({ ...boost, refund_amount: amount });
  }

  /** Daily: rejected boosts not fixed within 7 days are refunded in full. */
  @Cron('41 3 * * *')
  async autoRefundStaleRejected(): Promise<void> {
    const before = new Date(Date.now() - BOOST_REJECTED_AUTO_REFUND_DAYS * 24 * 3600 * 1000).toISOString();
    const res = await this.hasura.executeQuery<{ business_boosts: Array<{ id: string }> }>(STALE_REJECTED_GQL, { before, limit: 50 });
    for (const row of res?.business_boosts ?? []) {
      await this.refundRejected(row.id).catch((e) => this.logger.error(`Auto-refund ${row.id} failed: ${e.message}`));
    }
  }

  /** Business fixed a rejected boost (e.g. its products): back to ops review; old Meta ads are archived and rebuilt on approval. */
  async resubmitRejected(boostId: string, businessId: string) {
    const boost = await this.loadBoost(boostId);
    if (boost.business_id !== businessId) throw new HttpException('Not your boost', HttpStatus.FORBIDDEN);
    if (boost.status !== 'rejected') throw new BadRequestException('Only rejected boosts can be resubmitted');
    if (boost.refund_amount != null) throw new BadRequestException('This boost is already being refunded');
    if (!boost.payment_reference) throw new BadRequestException('This boost was never paid');
    await this.boosts.assertEligible(businessId);
    for (const adId of boost.meta_ad_ids ?? []) {
      await this.meta.setStatus(adId, 'ARCHIVED').catch((e) => this.logger.warn(`Archive ad ${adId}: ${e.message}`));
    }
    // The catalog ad is rebuilt on re-approval: fresh product set (current alcohol exclusions),
    // creative and ad; the campaign and ad set (budget, area) are reused.
    const res = await this.hasura.executeMutation<{ update_business_boosts: { affected_rows: number } }>(
      RESUBMIT_REJECTED_GQL,
      {
        id: boost.id,
        set: {
          status: 'in_review',
          meta_ad_ids: null,
          meta_product_set_id: null,
          meta_creative_id: null,
          approved_at: null,
          rejection_reason: null,
        },
      }
    );
    if ((res?.update_business_boosts?.affected_rows ?? 0) === 0) {
      throw new BadRequestException('Boost is no longer rejected');
    }
    return { status: 'in_review' };
  }

  /**
   * Finished with unspent budget: the business picks "extend" (same Meta budget, longer run)
   * or "wallet" (refund of the unspent share of the ad budget; the fee is kept).
   */
  async settleUnspent(params: { boostId: string; businessId: string; choice: 'extend' | 'wallet' }) {
    const boost = await this.loadBoost(params.boostId);
    if (boost.business_id !== params.businessId) throw new HttpException('Not your boost', HttpStatus.FORBIDDEN);
    const resumed = await this.resumeUnspent(boost, params.choice);
    if (resumed) return resumed;
    if (boost.status !== 'completed') throw new BadRequestException('Only finished boosts have unspent budget');
    const refund = this.unspentRefund(boost);
    if (refund < minUnspentForChoice(boost.currency)) throw new BadRequestException('No unspent budget left on this boost');
    if (params.choice === 'wallet') return this.settleUnspentToWallet(boost, refund);
    await this.boosts.assertEligible(params.businessId);
    return this.settleUnspentByExtending(boost);
  }

  private async finishRejectedRefund(boost: PayBoostRow): Promise<{ refunded: number; fee_tax_included: true }> {
    const amount = Number(boost.refund_amount ?? boost.total_amount);
    await this.creditRefund(boost, amount, 'boost-refund-rejected', `Full refund (budget + fee, fee tax included) for rejected boost ${boost.id}`);
    if (boost.status === 'rejected') {
      const moved = await this.boosts.transition(boost.id, 'refunded', { refund_amount: amount }, 'rejected');
      if (!moved) throw new BadRequestException('Boost is no longer rejected');
    }
    if (boost.meta_campaign_id) await this.boostMeta.archive(boost.id).catch((e) => this.logger.warn(`Archive ${boost.id}: ${e.message}`));
    return { refunded: amount, fee_tax_included: BOOST_FEE_TAX_INCLUDED };
  }

  private async claimRejectRefund(boostId: string, amount: number): Promise<boolean> {
    const res = await this.hasura.executeMutation<{ update_business_boosts: { affected_rows: number } }>(
      CLAIM_REJECT_REFUND_GQL,
      { id: boostId, amount }
    );
    return (res?.update_business_boosts?.affected_rows ?? 0) > 0;
  }

  private unspentRefund(boost: PayBoostRow): number {
    return unspentBudgetRefund({
      adBudget: Number(boost.ad_budget_amount),
      currency: boost.currency,
      metaBudgetCad: Number(boost.meta_spend_cad),
      metaSpentCad: Number(boost.meta_spend_to_date_cad),
    });
  }

  /** A claim that credited or extended, then failed before the side effect finished. */
  private async resumeUnspent(boost: PayBoostRow, choice: 'extend' | 'wallet') {
    if (choice === 'wallet' && boost.status === 'refunded' && boost.unspent_choice === 'wallet') {
      const refunded = Number(boost.refund_amount ?? this.unspentRefund(boost));
      await this.creditUnspent(boost, refunded);
      return { choice: 'wallet' as const, refunded, currency: boost.currency, fee_tax_included: BOOST_FEE_TAX_INCLUDED };
    }
    if (choice === 'extend' && boost.status === 'active' && boost.unspent_choice === 'extend' && boost.ends_at) {
      await this.pushExtension(boost, boost.ends_at);
      const days = extendDays(boost.duration_days, Number(boost.meta_spend_cad), Number(boost.meta_spend_to_date_cad));
      return { choice: 'extend' as const, extra_days: days, ends_at: boost.ends_at };
    }
    return null;
  }

  private async settleUnspentToWallet(boost: PayBoostRow, refund: number) {
    const moved = await this.boosts.transition(
      boost.id,
      'refunded',
      { refund_amount: refund, unspent_choice: 'wallet' },
      'completed'
    );
    if (!moved) throw new BadRequestException('Unspent budget already settled');
    await this.creditUnspent(boost, refund);
    if (boost.meta_campaign_id) await this.boostMeta.archive(boost.id).catch((e) => this.logger.warn(`Archive ${boost.id}: ${e.message}`));
    return { choice: 'wallet' as const, refunded: refund, currency: boost.currency, fee_tax_included: BOOST_FEE_TAX_INCLUDED };
  }

  private async settleUnspentByExtending(boost: PayBoostRow) {
    if (!boost.meta_adset_id || !boost.meta_campaign_id) throw new BadRequestException('Boost has no Meta ad set to extend');
    const days = extendDays(boost.duration_days, Number(boost.meta_spend_cad), Number(boost.meta_spend_to_date_cad));
    const end = new Date(Date.now() + days * 24 * 3600 * 1000).toISOString();
    const moved = await this.boosts.transition(
      boost.id,
      'active',
      { unspent_choice: 'extend', ends_at: end, completed_at: null, meta_effective_status: 'ACTIVE' },
      'completed'
    );
    if (!moved) throw new BadRequestException('Unspent budget already settled');
    await this.pushExtension(boost, end);
    return { choice: 'extend' as const, extra_days: days, ends_at: end };
  }

  /** Same lifetime budget; spend so far still counts, so only the end date moves. */
  private async pushExtension(boost: PayBoostRow, end: string): Promise<void> {
    if (!boost.meta_adset_id) throw new BadRequestException('Boost has no Meta ad set to extend');
    await this.meta.updateAdSetSchedule(boost.meta_adset_id, null, end);
    await this.activateObjects(boost);
  }

  private async creditUnspent(boost: PayBoostRow, refund: number): Promise<void> {
    await this.creditRefund(
      boost,
      refund,
      'boost-refund-unspent',
      `Unspent ad budget refund for boost ${boost.id} (Rendasua fee tax included, kept)`
    );
  }

  private async creditRefund(boost: PayBoostRow, amount: number, keyPrefix: string, memo: string) {
    if (!(amount > 0)) return;
    const accountId = await this.walletAccountId(boost);
    const res = await this.accounts.registerDepositIfNotExists({
      accountId,
      amount,
      referenceId: boost.id,
      memo,
      skipCashAdvanceRepayment: true,
      idempotencyKey: `${keyPrefix}:${boost.id}`,
    });
    if (!res.success) throw new Error(`Boost refund to wallet failed for ${boost.id}: ${res.error}`);
  }

  private async walletAccountId(boost: PayBoostRow, currency?: string): Promise<string> {
    const userId = boost.business?.user_id;
    if (!userId) throw new BadRequestException('Business owner not found');
    const res = await this.hasura.executeQuery<{ accounts: Array<{ id: string }> }>(ACCOUNT_GQL, { userId, currency: (currency || boost.currency).toUpperCase() });
    const id = res?.accounts?.[0]?.id;
    if (!id) throw new BadRequestException(`No ${boost.currency} wallet for this business`);
    return id;
  }

  // ---------- Activation (the only path that starts real spend) ----------

  /**
   * Ops-only: start delivery of a paid, ops-approved boost whose PAUSED objects exist
   * (submitted → in_meta_review). Sets the real schedule, then turns ads, ad set and
   * campaign ACTIVE; Meta reviews before anything is shown.
   */
  async activate(boostId: string) {
    const boost = await this.loadBoost(boostId);
    if (boost.status !== 'submitted') throw new BadRequestException('Only submitted (paid, approved, PAUSED) boosts can be activated');
    if (!boost.payment_reference) throw new BadRequestException('Boost has no payment');
    if (!boost.meta_campaign_id || !boost.meta_adset_id || !(boost.meta_ad_ids?.length)) {
      throw new BadRequestException('Boost has no Meta objects yet');
    }
    const start = new Date(Date.now() + 5 * 60 * 1000);
    const end = new Date(start.getTime() + boost.duration_days * 24 * 3600 * 1000);
    await this.meta.updateAdSetSchedule(boost.meta_adset_id, start.toISOString(), end.toISOString());
    await this.activateObjects(boost);
    await this.boosts.transition(
      boost.id,
      'in_meta_review',
      {
        starts_at: start.toISOString(),
        ends_at: end.toISOString(),
        meta_effective_status: 'PENDING_REVIEW',
        meta_last_synced_at: new Date().toISOString(),
      },
      'submitted'
    );
    this.logger.warn(`Boost ${boost.id} ACTIVATED on Meta (${this.meta.kind}) until ${end.toISOString()}`);
    return { status: 'in_meta_review', starts_at: start.toISOString(), ends_at: end.toISOString(), meta_client: this.meta.kind };
  }

  private async activateObjects(boost: PayBoostRow) {
    for (const adId of boost.meta_ad_ids ?? []) await this.meta.activate(adId);
    if (boost.meta_adset_id) await this.meta.activate(boost.meta_adset_id);
    if (boost.meta_campaign_id) await this.meta.activate(boost.meta_campaign_id);
  }
}

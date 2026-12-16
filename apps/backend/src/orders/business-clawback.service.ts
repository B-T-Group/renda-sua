import { Injectable, Logger } from '@nestjs/common';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { AccountsService } from '../accounts/accounts.service';
import { fromMinor, toMinor } from '../commissions/money-rounding';
import { prorate } from '../order-pricing/order-pricing.util';
import type { RefundOrderContext } from './refund.types';

interface ClawbackLedger {
  businessCredited: number;
  commissionCredited: number;
  priorBusiness: number;
  priorCommission: number;
  referenceUsed: boolean;
  hqUserId: string | null;
}

const LEDGER_QUERY = `
  query ClawbackLedger($orderId: uuid!, $ref: String!) {
    business: commission_payouts_aggregate(
      where: {
        order_id: { _eq: $orderId }
        recipient_type: { _eq: "business" }
        commission_type: { _eq: "order_subtotal" }
      }
    ) { aggregate { sum { amount } } }
    commission: commission_payouts_aggregate(
      where: {
        order_id: { _eq: $orderId }
        recipient_type: { _eq: "rendasua" }
        commission_type: { _eq: "item_sale" }
      }
    ) { aggregate { sum { amount } } }
    prior: order_refund_clawbacks_aggregate(where: { order_id: { _eq: $orderId } }) {
      aggregate { sum { business_amount commission_reversed_amount } }
    }
    used: order_refund_clawbacks(where: { reference_id: { _eq: $ref } }, limit: 1) { id }
    hq: users(where: { email: { _eq: "hq@rendasua.com" } }, limit: 1) { id }
  }
`;

/**
 * Takes back from the business what a client refund returns, limited to what the
 * business was actually credited for the order.
 *
 * - Item part of the refund = min(refund, buyer item subtotal); delivery is never the
 *   business's, so it is not clawed back.
 * - Business clawback = credited x item part / buyer item subtotal (pro-rata for partial
 *   refunds), capped so all clawbacks never exceed what was credited. Nothing credited
 *   (not settled yet) means nothing to take back.
 * - Rendasua's item commission is reversed in the same proportion from the HQ wallet.
 *   The tax on it goes back to the card through the Stripe Tax reversal.
 * - One order_refund_clawbacks row per refund payment: a replay never debits twice.
 */
@Injectable()
export class BusinessClawbackService {
  private readonly logger = new Logger(BusinessClawbackService.name);

  constructor(
    private readonly hasuraSystemService: HasuraSystemService,
    private readonly accountsService: AccountsService
  ) {}

  async clawbackItemSubtotal(
    order: RefundOrderContext,
    amount: number,
    referenceId: string
  ): Promise<void> {
    if (!(amount > 0)) {
      return;
    }
    const currency = order.currency;
    const ledger = await this.loadLedger(order.id, referenceId);
    if (ledger.referenceUsed) {
      this.logger.warn(`Clawback already recorded for ${referenceId}, skipping`);
      return;
    }
    const subtotal = Number(order.subtotal) || 0;
    const itemPart = Math.min(amount, subtotal);
    const businessAmount = this.capped(
      prorate(ledger.businessCredited, itemPart, subtotal, currency),
      ledger.businessCredited - ledger.priorBusiness,
      currency
    );
    const commissionAmount = this.capped(
      prorate(ledger.commissionCredited, itemPart, subtotal, currency),
      ledger.commissionCredited - ledger.priorCommission,
      currency
    );
    const claimed = await this.claimReference(
      order,
      referenceId,
      amount,
      businessAmount,
      commissionAmount
    );
    if (!claimed) return;

    if (businessAmount > 0) {
      await this.debitBusiness(order, businessAmount, referenceId);
    }
    if (commissionAmount > 0 && ledger.hqUserId) {
      await this.reverseCommission(order, ledger.hqUserId, commissionAmount, referenceId);
    }
  }

  private capped(value: number, remaining: number, currency: string): number {
    const cap = Math.max(0, toMinor(remaining, currency));
    return fromMinor(Math.min(toMinor(value, currency), cap), currency);
  }

  private async loadLedger(orderId: string, referenceId: string): Promise<ClawbackLedger> {
    const res = await this.hasuraSystemService.executeQuery<any>(LEDGER_QUERY, {
      orderId,
      ref: referenceId,
    });
    const sum = (node: any, field = 'amount') =>
      Number(node?.aggregate?.sum?.[field] ?? 0) || 0;
    return {
      businessCredited: sum(res?.business),
      commissionCredited: sum(res?.commission),
      priorBusiness: sum(res?.prior, 'business_amount'),
      priorCommission: sum(res?.prior, 'commission_reversed_amount'),
      referenceUsed: (res?.used ?? []).length > 0,
      hqUserId: res?.hq?.[0]?.id ?? null,
    };
  }

  /** Insert the ledger row first; the unique reference_id makes a replay a no-op. */
  private async claimReference(
    order: RefundOrderContext,
    referenceId: string,
    refundAmount: number,
    businessAmount: number,
    commissionAmount: number
  ): Promise<boolean> {
    const res = await this.hasuraSystemService.executeMutation<any>(
      `mutation ClaimClawback($object: order_refund_clawbacks_insert_input!) {
        insert_order_refund_clawbacks_one(
          object: $object
          on_conflict: { constraint: order_refund_clawbacks_reference_id_key, update_columns: [] }
        ) { id }
      }`,
      {
        object: {
          order_id: order.id,
          reference_id: referenceId,
          currency: order.currency,
          refund_amount: refundAmount,
          business_amount: businessAmount,
          commission_reversed_amount: commissionAmount,
        },
      }
    );
    return !!res?.insert_order_refund_clawbacks_one?.id;
  }

  private async debitBusiness(
    order: RefundOrderContext,
    amount: number,
    referenceId: string
  ): Promise<void> {
    const account = await this.hasuraSystemService.getAccount(
      order.business.user_id,
      order.currency,
      order.business_location_id ?? undefined
    );
    if (!account) {
      this.logger.warn(`Clawback skipped: no business account for order ${order.order_number}`);
      await this.recordShortfall(referenceId, amount);
      return;
    }
    const result = await this.accountsService.registerTransaction({
      accountId: account.id,
      amount,
      transactionType: 'withdrawal',
      memo: `Refund clawback for order ${order.order_number}`,
      referenceId,
    });
    if (!result.success) {
      this.logger.warn(`Clawback debt for order ${order.order_number}: ${result.error}`);
      await this.recordShortfall(referenceId, amount);
      await this.recordClawbackDebt(order, amount, result.error);
    }
  }

  private async reverseCommission(
    order: RefundOrderContext,
    hqUserId: string,
    amount: number,
    referenceId: string
  ): Promise<void> {
    const account = await this.hasuraSystemService.getAccount(hqUserId, order.currency);
    if (!account) {
      this.logger.error(
        `Commission reversal skipped: no HQ ${order.currency} account (order ${order.order_number})`
      );
      return;
    }
    const result = await this.accountsService.registerTransaction({
      accountId: account.id,
      amount,
      transactionType: 'withdrawal',
      memo: `Refund commission reversal for order ${order.order_number}`,
      referenceId,
    });
    if (!result.success) {
      this.logger.error(
        `Commission reversal failed for order ${order.order_number}: ${result.error}`
      );
    }
  }

  private async recordShortfall(referenceId: string, amount: number): Promise<void> {
    try {
      await this.hasuraSystemService.executeMutation(
        `mutation ClawbackShortfall($ref: String!, $amount: numeric!) {
          update_order_refund_clawbacks(
            where: { reference_id: { _eq: $ref } }
            _set: { business_shortfall: $amount }
          ) { affected_rows }
        }`,
        { ref: referenceId, amount }
      );
    } catch (error: any) {
      this.logger.warn(
        `Could not record clawback shortfall for ${referenceId}: ${error?.message}`
      );
    }
  }

  private async recordClawbackDebt(
    order: RefundOrderContext,
    amount: number,
    error?: string
  ): Promise<void> {
    const mutation = `
      mutation InsertClawbackNote($object: order_refund_events_insert_input!) {
        insert_order_refund_events_one(object: $object) { id }
      }
    `;
    const reqQuery = `
      query LatestReq($oid: uuid!) {
        order_refund_requests(
          where: { order_id: { _eq: $oid } }
          order_by: { created_at: desc }
          limit: 1
        ) { id }
      }
    `;
    const reqRes = await this.hasuraSystemService.executeQuery<{
      order_refund_requests: { id: string }[];
    }>(reqQuery, { oid: order.id });
    const refundRequestId = reqRes.order_refund_requests[0]?.id;
    if (!refundRequestId) {
      return;
    }
    await this.hasuraSystemService.executeMutation(mutation, {
      object: {
        refund_request_id: refundRequestId,
        event_type: 'clawback_debt',
        actor_type: 'system',
        payload: { amount, currency: order.currency, error: error ?? null },
      },
    });
  }
}

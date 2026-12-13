import { Injectable, Logger } from '@nestjs/common';
import type Stripe from 'stripe';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { PRICING_VERSION_NET } from '../order-pricing/order-pricing.util';
import { StripePaymentsDatabaseService } from '../stripe-payments/stripe-payments-database.service';
import { StripeService } from '../stripe-payments/stripe.service';
import {
  v2TaxUpdateFromSession,
  type CheckoutV2TaxUpdate,
} from './checkout-session-tax-split.util';
import { normalizeSessionBreakdown } from './order-tax-snapshot.util';
import { OrderTaxStatus } from './stripe-tax.constants';
import { StripeTaxCheckoutBuilderService } from './stripe-tax-checkout-builder.service';

@Injectable()
export class StripeTaxOrderPersistenceService {
  private readonly logger = new Logger(StripeTaxOrderPersistenceService.name);

  constructor(
    private readonly hasura: HasuraSystemService,
    private readonly stripeService: StripeService,
    private readonly paymentsDb: StripePaymentsDatabaseService,
    private readonly taxBuilder: StripeTaxCheckoutBuilderService
  ) {}

  async finalizeFromCheckoutSession(
    orderNumber: string,
    session: Stripe.Checkout.Session,
    transactionId: string
  ): Promise<void> {
    const order = await this.getOrderByNumber(orderNumber);
    if (!order) {
      this.logger.warn(`Tax finalize: order not found ${orderNumber}`);
      return;
    }
    if (order.tax_status === 'finalized') return;

    const expanded = await this.sessionForFinalize(session, order);
    if (Number(order.pricing_version) >= PRICING_VERSION_NET) {
      await this.persistNetPricingTax(order, expanded);
    }

    const taxAmountMajor = this.majorAmount(
      expanded.total_details?.amount_tax ?? 0,
      order.currency
    );
    const totalMajor = this.majorAmount(expanded.amount_total ?? 0, order.currency);
    const subtotalMajor = this.majorAmount(
      expanded.amount_subtotal ?? 0,
      order.currency
    );

    await this.hasura.executeMutation(
      `
      mutation FinalizeOrderTax(
        $orderId: uuid!
        $taxAmount: numeric!
        $totalAmount: numeric!
        $taxStatus: String!
        $jurisdiction: jsonb
        $breakdown: jsonb
      ) {
        update_orders_by_pk(
          pk_columns: { id: $orderId }
          _set: {
            tax_amount: $taxAmount
            total_amount: $totalAmount
            tax_status: $taxStatus
            tax_jurisdiction: $jurisdiction
            tax_breakdown: $breakdown
            updated_at: "now()"
          }
        ) { id }
      }
    `,
      {
        orderId: order.id,
        taxAmount: taxAmountMajor,
        totalAmount: totalMajor,
        taxStatus: 'finalized' as OrderTaxStatus,
        jurisdiction: this.extractJurisdiction(expanded),
        breakdown: normalizeSessionBreakdown(expanded.total_details?.breakdown),
      }
    );

    await this.paymentsDb.updateTransaction(transactionId, {
      amount: totalMajor,
      amount_subtotal: subtotalMajor,
      amount_tax: taxAmountMajor,
    });
  }

  private async sessionForFinalize(
    session: Stripe.Checkout.Session,
    order: { pricing_version?: number | null }
  ): Promise<Stripe.Checkout.Session> {
    const needsLines = Number(order.pricing_version) >= PRICING_VERSION_NET;
    if (!needsLines && session.total_details?.amount_tax != null) return session;
    if (!session.id) return session;
    return this.stripeService.retrieveCheckoutSessionExpanded(session.id);
  }

  /** Item tax joins the business payout before the order is marked finalized. */
  private async persistNetPricingTax(
    order: { id: string; currency: string; merchant_items_subtotal?: number | null },
    session: Stripe.Checkout.Session
  ): Promise<void> {
    if (order.merchant_items_subtotal == null) return;
    const merchant = Number(order.merchant_items_subtotal);
    if (!Number.isFinite(merchant)) return;
    const update = this.netTaxUpdate(order.currency, merchant, session);
    if (!update) {
      this.logger.warn(`checkout_tax_split_skipped order=${order.id}: line tax could not be attributed`);
      return;
    }
    await this.saveNetTax(order.id, update);
    await this.saveLineTaxes(order.id, update.itemLineTaxes);
  }

  private netTaxUpdate(
    currency: string,
    merchantItemsSubtotal: number,
    session: Stripe.Checkout.Session
  ): CheckoutV2TaxUpdate | null {
    const lines = (session.line_items?.data ?? []) as Array<{
      amount_tax?: number | null;
      price?: { product?: unknown } | null;
    }>;
    return v2TaxUpdateFromSession({
      lines,
      currency,
      sessionTaxMinor: session.total_details?.amount_tax ?? 0,
      amountTotalMinor: session.amount_total ?? 0,
      merchantItemsSubtotal,
      fromMinor: (minor, cur) => this.taxBuilder.fromMinorUnits(minor, cur),
    });
  }

  private async saveNetTax(orderId: string, update: CheckoutV2TaxUpdate): Promise<void> {
    await this.hasura.executeMutation(
      `mutation SaveCheckoutNetTax($id: uuid!, $set: orders_set_input!) {
        update_orders_by_pk(pk_columns: { id: $id }, _set: $set) { id }
      }`,
      {
        id: orderId,
        set: {
          item_tax_amount: update.itemTax,
          commission_tax_amount: update.commissionTax,
          service_fee_tax_amount: update.serviceFeeTax,
          business_net_total: update.businessNetTotal,
          client_charged_total: update.clientChargedTotal,
        },
      }
    );
  }

  private async saveLineTaxes(
    orderId: string,
    itemLineTaxes: Record<string, number>
  ): Promise<void> {
    for (const [inventoryId, tax] of Object.entries(itemLineTaxes)) {
      if (!inventoryId) continue;
      await this.hasura.executeMutation(
        `mutation SaveCheckoutItemTax($orderId: uuid!, $inv: uuid!, $tax: numeric!) {
          update_order_items(
            where: { order_id: { _eq: $orderId }, business_inventory_id: { _eq: $inv } }
            _set: { tax_amount: $tax }
          ) { affected_rows }
        }`,
        { orderId, inv: inventoryId, tax }
      );
    }
  }

  private async getOrderByNumber(orderNumber: string): Promise<{
    id: string;
    currency: string;
    tax_status: string;
    pricing_version?: number | null;
    merchant_items_subtotal?: number | null;
  } | null> {
    const query = `
      query OrderForTax($orderNumber: String!) {
        orders(where: { order_number: { _eq: $orderNumber } }, limit: 1) {
          id
          currency
          tax_status
          pricing_version
          merchant_items_subtotal
        }
      }
    `;
    const response = await this.hasura.executeQuery(query, { orderNumber });
    return response.orders?.[0] ?? null;
  }

  private majorAmount(minor: number, currency: string): number {
    return this.taxBuilder.fromMinorUnits(minor, currency);
  }

  private extractJurisdiction(
    session: Stripe.Checkout.Session
  ): Record<string, string> | null {
    const addr = session.customer_details?.address;
    if (!addr) return null;
    return {
      country: addr.country ?? '',
      state: addr.state ?? '',
      postal_code: addr.postal_code ?? '',
      city: addr.city ?? '',
    };
  }
}

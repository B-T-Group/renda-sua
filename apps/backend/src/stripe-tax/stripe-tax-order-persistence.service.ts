import { Injectable, Logger } from '@nestjs/common';
import type Stripe from 'stripe';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import {
  businessNetTotal,
  PRICING_VERSION_NET,
} from '../order-pricing/order-pricing.util';
import { StripePaymentsDatabaseService } from '../stripe-payments/stripe-payments-database.service';
import { StripeService } from '../stripe-payments/stripe.service';
import { normalizeSessionBreakdown } from './order-tax-snapshot.util';
import { OrderTaxStatus } from './stripe-tax.constants';
import {
  checkoutLineTaxRows,
  splitCalculationTax,
  type OrderTaxSplit,
} from './stripe-tax-calculation.service';
import { StripeTaxCheckoutBuilderService } from './stripe-tax-checkout-builder.service';

type OrderForTax = {
  id: string;
  currency: string;
  tax_status: string;
  pricing_version?: number | string | null;
  merchant_items_subtotal?: number | string | null;
};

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

    const expanded = await this.expandSession(session);
    const taxAmountMajor = this.majorAmount(
      expanded.total_details?.amount_tax ?? 0,
      order.currency
    );
    const totalMajor = this.majorAmount(expanded.amount_total ?? 0, order.currency);
    const subtotalMajor = this.majorAmount(
      expanded.amount_subtotal ?? 0,
      order.currency
    );
    const split = await this.splitSessionTax(expanded.id, order.currency);
    await this.writeFinalizedTax(order, expanded, split, totalMajor, taxAmountMajor);
    await this.paymentsDb.updateTransaction(transactionId, {
      amount: totalMajor,
      amount_subtotal: subtotalMajor,
      amount_tax: taxAmountMajor,
    });
  }

  private async expandSession(
    session: Stripe.Checkout.Session
  ): Promise<Stripe.Checkout.Session> {
    if (session.total_details?.amount_tax != null) return session;
    return this.stripeService.retrieveCheckoutSessionExpanded(session.id);
  }

  private async splitSessionTax(
    sessionId: string,
    currency: string
  ): Promise<OrderTaxSplit | null> {
    try {
      const lines = await this.stripeService.listCheckoutSessionLineItems(sessionId);
      const rows = checkoutLineTaxRows(lines);
      if (!rows.some((row) => row.reference)) return null;
      return splitCalculationTax({ line_items: { data: rows } }, currency, (m, c) =>
        this.taxBuilder.fromMinorUnits(m, c)
      );
    } catch (error: any) {
      this.logger.error(`Tax split from checkout ${sessionId}: ${error?.message}`);
      return null;
    }
  }

  private async writeFinalizedTax(
    order: OrderForTax,
    expanded: Stripe.Checkout.Session,
    split: OrderTaxSplit | null,
    totalMajor: number,
    taxAmountMajor: number
  ): Promise<void> {
    await this.hasura.executeMutation(
      `mutation FinalizeOrderTax($orderId: uuid!, $set: orders_set_input!) {
        update_orders_by_pk(pk_columns: { id: $orderId }, _set: $set) { id }
      }`,
      {
        orderId: order.id,
        set: {
          tax_amount: taxAmountMajor,
          total_amount: totalMajor,
          tax_status: 'finalized' as OrderTaxStatus,
          tax_jurisdiction: this.extractJurisdiction(expanded),
          tax_breakdown: normalizeSessionBreakdown(expanded.total_details?.breakdown),
          updated_at: 'now()',
          ...this.netPricingTaxFields(order, split, totalMajor),
        },
      }
    );
    await this.writeItemTaxes(order.id, split);
  }

  private netPricingTaxFields(
    order: OrderForTax,
    split: OrderTaxSplit | null,
    chargedTotal: number
  ) {
    if (!split || Number(order.pricing_version) < PRICING_VERSION_NET) return {};
    return {
      item_tax_amount: split.itemTax,
      commission_tax_amount: split.commissionTax,
      service_fee_tax_amount: split.serviceFeeTax,
      business_net_total: businessNetTotal(
        Number(order.merchant_items_subtotal) || 0,
        split.itemTax,
        order.currency
      ),
      client_charged_total: chargedTotal,
    };
  }

  private async writeItemTaxes(
    orderId: string,
    split: OrderTaxSplit | null
  ): Promise<void> {
    if (!split) return;
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    for (const [inventoryId, tax] of Object.entries(split.itemLineTaxes)) {
      if (!uuid.test(inventoryId)) continue;
      await this.hasura.executeMutation(
        `mutation SaveOrderItemTax($orderId: uuid!, $inv: uuid!, $tax: numeric!) {
          update_order_items(
            where: { order_id: { _eq: $orderId }, business_inventory_id: { _eq: $inv } }
            _set: { tax_amount: $tax }
          ) { affected_rows }
        }`,
        { orderId, inv: inventoryId, tax }
      );
    }
  }

  private async getOrderByNumber(orderNumber: string): Promise<OrderForTax | null> {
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

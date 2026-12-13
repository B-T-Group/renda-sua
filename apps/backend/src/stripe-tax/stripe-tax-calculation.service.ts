import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { StripeConfig } from '../config/configuration';
import { StripeService } from '../stripe-payments/stripe.service';
import { StripeTaxCheckoutBuilderService } from './stripe-tax-checkout-builder.service';
import { OrderTaxLifecycleService } from './order-tax-lifecycle.service';
import {
  COMMISSION_TAX_LINE_REFERENCE,
  SERVICE_FEE_TAX_LINE_REFERENCE,
} from './stripe-tax-checkout-builder.service';
import type { OrderTaxLineInput } from './stripe-tax-checkout-builder.service';
import type { HostedCheckoutComputedTax } from '../stripe-payments/stripe.service';
import { splitOutsideTaxDiscount } from './checkout-outside-tax.util';
import { STRIPE_TAX_CODE_NONTAXABLE } from './stripe-tax.constants';
import { normalizeLanguage } from '../notifications/email-template-data';

export interface CalculateHostedCheckoutTaxParams
  extends Omit<CalculateOrderTaxParams, 'transactionId'> {
  /** What the buyer sees per item: buyer unit price (merchant + commission) and quantity. */
  displayItems: Array<{ name: string; unitPrice: number; quantity: number }>;
  /** Client's preferred_language; picks the Checkout labels and locale (EN/FR). */
  preferredLanguage?: string | null;
}

/** Hosted Checkout labels in the client's language (normalizeLanguage: empty defaults to FR). */
export const HOSTED_CHECKOUT_LABELS = {
  en: { serviceFee: 'Service fee', taxes: 'Taxes', adjustment: 'Adjustment', delivery: 'Delivery' },
  fr: { serviceFee: 'Frais de service', taxes: 'Taxes', adjustment: 'Ajustement', delivery: 'Livraison' },
} as const;

export interface HostedCheckoutTaxResult {
  calculationId: string;
  split: OrderTaxSplit;
  checkout: HostedCheckoutComputedTax;
  /** Exactly what the session charges: taxed base + delivery + tax. Major units. */
  amountTotal: number;
  amountTax: number;
}

export interface CalculateOrderTaxParams {
  orderNumber: string;
  /** When set, the calculation is persisted as an order_tax_snapshots row. */
  orderId?: string;
  currency: string;
  orderItems: OrderTaxLineInput[];
  deliveryFee: number;
  discountAmount: number;
  serviceFee?: number;
  /** Net pricing (pricing_version 2) commission; undefined/null = legacy pricing. */
  commissionAmount?: number | null;
  deliveryAddress: {
    address_line_1: string;
    address_line_2?: string | null;
    city: string;
    state: string;
    postal_code: string;
    country: string;
  };
  transactionId: string;
}

/** Tax split by level. Item tax is owed by the business; fee taxes are Rendasua's. */
export interface OrderTaxSplit {
  itemTax: number;
  commissionTax: number;
  serviceFeeTax: number;
  /** Item-line tax keyed by line reference (business_inventory_id). */
  itemLineTaxes: Record<string, number>;
}

export interface CalculateOrderTaxResult {
  calculationId: string;
  /** What the PaymentIntent is raised to (calculation total minus any discount outside tax). */
  amountTotal: number;
  split?: OrderTaxSplit;
  amountTax: number;
  amountSubtotal: number;
  clientSecret?: string | null;
}

type CheckoutTaxLine = {
  amount_tax?: number | null;
  description?: string | null;
  price?: unknown;
};

function productFromPrice(price: unknown): { name?: string | null; metadata?: Record<string, string> | null } | null {
  if (!price || typeof price !== 'object' || !('product' in price)) return null;
  const product = (price as { product?: unknown }).product;
  if (!product || typeof product !== 'object') return null;
  return product as { name?: string | null; metadata?: Record<string, string> | null };
}

/** Checkout line reference: product metadata, else the builder's English names. */
export function checkoutLineTaxReference(line: CheckoutTaxLine): string {
  const product = productFromPrice(line.price);
  const meta = product?.metadata?.reference?.trim();
  if (meta) return meta;
  const name = product?.name || line.description || '';
  if (name === 'Rendasua commission') return COMMISSION_TAX_LINE_REFERENCE;
  if (name === 'Service fee') return SERVICE_FEE_TAX_LINE_REFERENCE;
  return name;
}

/** Map Checkout Session line items into the shape splitCalculationTax reads. */
export function checkoutLineTaxRows(
  lines: CheckoutTaxLine[]
): Array<{ reference: string | null; amount_tax: number | null }> {
  return lines.map((line) => ({
    reference: checkoutLineTaxReference(line) || null,
    amount_tax: line.amount_tax ?? 0,
  }));
}

/** Sum Stripe Tax line taxes by level, using the line references the builder sets. */
export function splitCalculationTax(
  calculation: { line_items?: { data?: Array<{ reference?: string | null; amount_tax?: number | null }> } | null },
  currency: string,
  fromMinor: (minor: number, currency: string) => number
): OrderTaxSplit {
  let item = 0;
  let commission = 0;
  let serviceFee = 0;
  const itemLineMinor: Record<string, number> = {};
  for (const line of calculation.line_items?.data ?? []) {
    const tax = Math.max(0, Number(line.amount_tax) || 0);
    const ref = line.reference ?? '';
    if (ref === COMMISSION_TAX_LINE_REFERENCE) commission += tax;
    else if (ref === SERVICE_FEE_TAX_LINE_REFERENCE) serviceFee += tax;
    else {
      item += tax;
      itemLineMinor[ref] = (itemLineMinor[ref] ?? 0) + tax;
    }
  }
  const itemLineTaxes: Record<string, number> = {};
  for (const [ref, minor] of Object.entries(itemLineMinor)) {
    itemLineTaxes[ref] = fromMinor(minor, currency);
  }
  return {
    itemTax: fromMinor(item, currency),
    commissionTax: fromMinor(commission, currency),
    serviceFeeTax: fromMinor(serviceFee, currency),
    itemLineTaxes,
  };
}

@Injectable()
export class StripeTaxCalculationService {
  constructor(
    private readonly stripeService: StripeService,
    private readonly taxBuilder: StripeTaxCheckoutBuilderService,
    private readonly configService: ConfigService,
    private readonly taxLifecycle: OrderTaxLifecycleService
  ) {}

  private get config(): StripeConfig {
    return this.configService.get<StripeConfig>('stripe') as StripeConfig;
  }

  async calculateForOrder(
    params: CalculateOrderTaxParams
  ): Promise<CalculateOrderTaxResult | null> {
    if (!this.config.taxEnabled) return null;
    const customerAddress = this.taxBuilder.addressFromRecord(
      params.deliveryAddress
    );
    if (!customerAddress) return null;
    if (!this.taxBuilder.isTaxEnabledForCountry(customerAddress.country)) {
      return null;
    }

    const lineItems = this.taxBuilder.buildLineItems({
      currency: params.currency,
      orderItems: params.orderItems,
      deliveryFee: 0,
      discountAmount: params.discountAmount,
      serviceFee: params.serviceFee,
      commissionAmount: params.commissionAmount,
      customerAddress,
    });
    const discountOutsideTax = this.taxBuilder.discountOutsideTax({
      currency: params.currency,
      orderItems: params.orderItems,
      deliveryFee: 0,
      discountAmount: params.discountAmount,
      serviceFee: params.serviceFee,
      commissionAmount: params.commissionAmount,
    });
    if (lineItems.length === 0 && params.deliveryFee <= 0) return null;

    const shippingCost = this.taxBuilder.buildShippingCostForTax(
      params.deliveryFee,
      params.currency
    );

    const calculation = await this.stripeService.createTaxCalculation({
      currency: params.currency,
      customerAddress,
      lineItems,
      shippingCost,
    });

    const amountTotal = Math.max(
      0,
      this.taxBuilder.fromMinorUnits(calculation.amount_total, params.currency) -
        discountOutsideTax
    );
    const amountTax = this.taxBuilder.fromMinorUnits(
      calculation.tax_amount_exclusive,
      params.currency
    );
    const amountSubtotal = amountTotal - amountTax;

    const calculationId = calculation.id ?? '';
    if (!calculationId) return null;

    if (params.orderId) {
      // Best effort: the snapshot must never block checkout.
      await this.taxLifecycle.recordEstimate({
        orderId: params.orderId,
        currency: params.currency,
        calculation,
      });
    }

    return {
      calculationId,
      amountTotal,
      split: splitCalculationTax(calculation, params.currency, (m, c) =>
        this.taxBuilder.fromMinorUnits(m, c)
      ),
      amountTax,
      amountSubtotal,
    };
  }

  /**
   * Hosted Checkout (web) tax, computed like PaymentSheet: one Stripe Tax Calculation on the
   * same lines Checkout's automatic tax used (merchant-price items, the commission on its own
   * general-services line, the service fee), the same address, the delivery fee as nontaxable
   * shipping after it absorbed the discount above the commission, and any remainder as a
   * pre-tax coupon spread over the taxable lines. The buyer then sees buyer-price item lines,
   * the service fee and one Taxes line; the difference between those lines and the taxed base
   * is a single discount, so the charged total is unchanged.
   */
  async calculateForHostedCheckout(
    params: CalculateHostedCheckoutTaxParams
  ): Promise<HostedCheckoutTaxResult | null> {
    if (!this.config.taxEnabled) return null;
    const customerAddress = this.taxBuilder.addressFromRecord(params.deliveryAddress);
    if (!customerAddress) return null;
    if (!this.taxBuilder.isTaxEnabledForCountry(customerAddress.country)) return null;

    const currency = params.currency;
    const toMinor = (v: number) => this.taxBuilder.toMinorUnits(v, currency);
    const base = {
      currency,
      orderItems: params.orderItems,
      deliveryFee: 0,
      discountAmount: params.discountAmount,
      serviceFee: params.serviceFee,
      commissionAmount: params.commissionAmount,
    };
    const taxLines = this.taxBuilder.buildLineItems({ ...base, customerAddress });
    if (taxLines.length === 0) return null;
    const outside = splitOutsideTaxDiscount(
      toMinor(params.deliveryFee || 0),
      toMinor(this.taxBuilder.discountOutsideTax(base))
    );
    const taxedLines = this.taxBuilder.applyPreTaxCoupon(taxLines, outside.couponMinor);

    const calculation = await this.stripeService.createTaxCalculation({
      currency,
      customerAddress,
      lineItems: taxedLines,
      shippingCost:
        outside.shippingMinor > 0
          ? { amount: outside.shippingMinor, taxCode: STRIPE_TAX_CODE_NONTAXABLE }
          : null,
    });
    const calculationId = calculation.id ?? '';
    if (!calculationId) return null;
    if (params.orderId) {
      await this.taxLifecycle.recordEstimate({ orderId: params.orderId, currency, calculation });
    }

    const lines = params.displayItems
      .map((item) => ({ name: item.name, unitAmount: toMinor(item.unitPrice), quantity: item.quantity }))
      .filter((line) => line.unitAmount > 0 && line.quantity > 0);
    const feeMinor = toMinor(params.serviceFee ?? 0);
    const locale = normalizeLanguage(params.preferredLanguage);
    const labels = HOSTED_CHECKOUT_LABELS[locale];
    if (feeMinor > 0) lines.push({ name: labels.serviceFee, unitAmount: feeMinor, quantity: 1 });
    const taxedBase = taxedLines.reduce((sum, l) => sum + (l.amount ?? l.unitAmount * l.quantity), 0);
    const shown = lines.reduce((sum, l) => sum + l.unitAmount * l.quantity, 0);
    let discountMinor = shown - taxedBase;
    if (discountMinor < 0) {
      // Never expected (buyer lines >= taxed base); keep the charged total exact anyway.
      lines.push({ name: labels.adjustment, unitAmount: -discountMinor, quantity: 1 });
      discountMinor = 0;
    }
    const taxMinor = Math.max(0, calculation.tax_amount_exclusive ?? 0);
    const fromMinor = (m: number, c: string) => this.taxBuilder.fromMinorUnits(m, c);
    return {
      calculationId,
      split: splitCalculationTax(calculation, currency, fromMinor),
      checkout: {
        calculationId,
        lines,
        taxMinor,
        taxLabel: labels.taxes,
        deliveryLabel: labels.delivery,
        locale,
        shippingMinor: outside.shippingMinor,
        discountMinor,
      },
      amountTotal: fromMinor(taxedBase + outside.shippingMinor + taxMinor, currency),
      amountTax: fromMinor(taxMinor, currency),
    };
  }
}

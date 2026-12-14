import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { StripeConfig } from '../config/configuration';
import { StripeService } from '../stripe-payments/stripe.service';
import { StripeTaxCheckoutBuilderService } from './stripe-tax-checkout-builder.service';
import { OrderTaxLifecycleService } from './order-tax-lifecycle.service';
import {
  COMMISSION_TAX_LINE_REFERENCE,
  SERVICE_FEE_TAX_LINE_REFERENCE,
  itemTaxCodeFor,
} from './stripe-tax-checkout-builder.service';
import type { OrderTaxLineInput } from './stripe-tax-checkout-builder.service';
import type { HostedCheckoutComputedTax } from '../stripe-payments/stripe.service';
import { splitOutsideTaxDiscount } from './checkout-outside-tax.util';
import { STRIPE_TAX_CODE_NONTAXABLE } from './stripe-tax.constants';
import { normalizeLanguage } from '../notifications/email-template-data';
import { allocateCheckoutLineTax } from './checkout-line-tax.util';

/** One checkout line as the preflight prices it (merchant price + commission = buyer price). */
export interface CheckoutTaxPreviewLineInput {
  business_inventory_id: string;
  item_variant_id?: string;
  name: string;
  quantity: number;
  merchantUnitPrice: number;
  buyerUnitPrice: number;
  taxCode?: string | null;
}

export interface CheckoutTaxPreviewLine {
  business_inventory_id: string;
  item_variant_id?: string;
  quantity: number;
  /** Buyer unit price before tax (same as the preflight item line). */
  unit_price: number;
  /** Buyer line total before tax. */
  line_total: number;
  /** Item tax plus this line's share of the tax on Rendasua's commission. */
  line_tax: number;
  /** line_total + line_tax. */
  line_total_after_tax: number;
  /** line_total_after_tax / quantity, rounded to the minor unit. */
  unit_price_after_tax: number;
}

/**
 * Display-only tax preview for Stripe Tax markets. Invariant: the sum of items[].line_tax
 * plus service_fee_tax equals total_tax, and total_tax is what Stripe Tax calculated for the
 * same lines, so (item lines after tax) + (service fee + service_fee_tax) is the order total
 * before delivery. Nothing here changes what is charged.
 */
export interface CheckoutTaxPreview {
  currency: string;
  items: CheckoutTaxPreviewLine[];
  service_fee_tax: number;
  total_tax: number;
}

const PREVIEW_TIMEOUT_MS = 3000;
const PREVIEW_CACHE_TTL_MS = 60_000;
const PREVIEW_CACHE_MAX = 200;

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
  private readonly logger = new Logger(StripeTaxCalculationService.name);
  private readonly previewCache = new Map<
    string,
    { expires: number; value: CheckoutTaxPreview | null }
  >();

  constructor(
    private readonly stripeService: StripeService,
    private readonly taxBuilder: StripeTaxCheckoutBuilderService,
    private readonly configService: ConfigService,
    private readonly taxLifecycle: OrderTaxLifecycleService
  ) {}

  private get config(): StripeConfig {
    return this.configService.get<StripeConfig>('stripe') as StripeConfig;
  }

  /**
   * Per-item after-tax amounts for the checkout screen. Builds the same Stripe Tax lines an
   * order would (item lines at the merchant price, the commission line, the service fee line),
   * asks for a calculation (no transaction is recorded, nothing is charged) and splits the tax
   * per item (see checkout-line-tax.util). Best effort: any failure, a slow Stripe call, or
   * numbers that do not add up return null and the client renders totals as before. Results
   * are cached for a minute per identical request.
   */
  async previewCheckoutLineTaxes(params: {
    currency: string;
    deliveryAddress: CalculateOrderTaxParams['deliveryAddress'];
    lines: CheckoutTaxPreviewLineInput[];
    serviceFee: number;
    itemsTaxExempt?: boolean | null;
  }): Promise<CheckoutTaxPreview | null> {
    if (!this.config.taxEnabled || params.lines.length === 0) return null;
    const customerAddress = this.taxBuilder.addressFromRecord(params.deliveryAddress);
    if (!customerAddress || !this.taxBuilder.isTaxEnabledForCountry(customerAddress.country)) {
      return null;
    }
    const key = JSON.stringify([params.currency, customerAddress, params.lines, params.serviceFee, params.itemsTaxExempt === true]);
    const now = Date.now();
    const hit = this.previewCache.get(key);
    if (hit && hit.expires > now) return hit.value;
    let value: CheckoutTaxPreview | null = null;
    try {
      value = await this.withTimeout(this.computeCheckoutLineTaxes(params, customerAddress));
    } catch (error) {
      this.logger.warn(
        `checkout_tax_preview_failed: ${error instanceof Error ? error.message : String(error)}`
      );
      return null;
    }
    if (this.previewCache.size >= PREVIEW_CACHE_MAX) this.previewCache.clear();
    this.previewCache.set(key, { expires: now + PREVIEW_CACHE_TTL_MS, value });
    return value;
  }

  private withTimeout<T>(work: Promise<T>): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('timeout')), PREVIEW_TIMEOUT_MS);
    });
    return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
  }

  private async computeCheckoutLineTaxes(
    params: {
      currency: string;
      lines: CheckoutTaxPreviewLineInput[];
      serviceFee: number;
      itemsTaxExempt?: boolean | null;
    },
    customerAddress: NonNullable<ReturnType<StripeTaxCheckoutBuilderService['addressFromRecord']>>
  ): Promise<CheckoutTaxPreview | null> {
    const { currency } = params;
    const toMinor = (v: number) => this.taxBuilder.toMinorUnits(v, currency);
    const rows = params.lines.map((line, idx) => {
      const merchantLineMinor = toMinor(line.merchantUnitPrice) * line.quantity;
      const buyerLineMinor = toMinor(line.buyerUnitPrice) * line.quantity;
      return { line, ref: `line_${idx}`, merchantLineMinor, buyerLineMinor };
    });
    // Commission = what the buyer pays above the merchant price (never negative per line).
    const commissionMinor = rows.reduce(
      (sum, r) => sum + Math.max(0, r.buyerLineMinor - r.merchantLineMinor),
      0
    );
    const taxLines = this.taxBuilder.buildLineItems({
      currency,
      orderItems: rows.map((r) => ({
        name: r.line.name,
        unitPrice: r.line.merchantUnitPrice,
        quantity: r.line.quantity,
        taxCode: itemTaxCodeFor(r.line.taxCode, params.itemsTaxExempt),
        reference: r.ref,
      })),
      deliveryFee: 0,
      discountAmount: 0,
      serviceFee: params.serviceFee,
      commissionAmount: this.taxBuilder.fromMinorUnits(commissionMinor, currency),
      customerAddress,
    });
    if (taxLines.length === 0) return null;
    const calculation = await this.stripeService.createTaxCalculation({
      currency,
      customerAddress,
      lineItems: taxLines,
      shippingCost: null,
    });
    const taxByRef = new Map<string, number>();
    for (const line of calculation.line_items?.data ?? []) {
      const ref = line.reference ?? '';
      taxByRef.set(ref, (taxByRef.get(ref) ?? 0) + Math.max(0, Number(line.amount_tax) || 0));
    }
    const commissionTax = taxByRef.get(COMMISSION_TAX_LINE_REFERENCE) ?? 0;
    const serviceFeeTax = taxByRef.get(SERVICE_FEE_TAX_LINE_REFERENCE) ?? 0;
    const allocated = allocateCheckoutLineTax(
      rows.map((r) => ({
        buyerLineMinor: r.buyerLineMinor,
        merchantLineMinor: r.merchantLineMinor,
        itemTaxMinor: taxByRef.get(r.ref) ?? 0,
      })),
      commissionTax
    );
    if (!allocated) return null;
    const totalTaxMinor =
      allocated.reduce((sum, a) => sum + a.lineTaxMinor, 0) + serviceFeeTax;
    // Never show numbers that differ from what Stripe calculated for the whole order.
    if (totalTaxMinor !== Math.max(0, calculation.tax_amount_exclusive ?? 0)) {
      this.logger.warn('checkout_tax_preview_mismatch');
      return null;
    }
    const fromMinor = (m: number) => this.taxBuilder.fromMinorUnits(m, currency);
    return {
      currency,
      items: rows.map((r, idx) => {
        const a = allocated[idx];
        const qty = Math.max(1, r.line.quantity);
        return {
          business_inventory_id: r.line.business_inventory_id,
          ...(r.line.item_variant_id ? { item_variant_id: r.line.item_variant_id } : {}),
          quantity: r.line.quantity,
          unit_price: r.line.buyerUnitPrice,
          line_total: fromMinor(r.buyerLineMinor),
          line_tax: fromMinor(a.lineTaxMinor),
          line_total_after_tax: fromMinor(a.lineTotalAfterTaxMinor),
          unit_price_after_tax: fromMinor(Math.round(a.lineTotalAfterTaxMinor / qty)),
        };
      }),
      service_fee_tax: fromMinor(serviceFeeTax),
      total_tax: fromMinor(totalTaxMinor),
    };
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

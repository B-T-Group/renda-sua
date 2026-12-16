import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { StripeConfig } from '../config/configuration';
import {
  StripeCheckoutTaxLineItem,
  StripeTaxCustomerAddress,
} from '../stripe-payments/stripe.service';
import {
  STRIPE_TAX_CODE_GENERAL_SERVICES,
  STRIPE_TAX_CODE_GENERAL_TANGIBLE,
  STRIPE_TAX_CODE_NONTAXABLE,
} from './stripe-tax.constants';

export const COMMISSION_TAX_LINE_REFERENCE = 'rendasua_commission';
export const SERVICE_FEE_TAX_LINE_REFERENCE = 'service_fee';

export interface OrderTaxLineInput {
  name: string;
  unitPrice: number;
  quantity: number;
  taxCode?: string | null;
  reference?: string;
}

/**
 * Tax code for an item line. A business that selected "Tax exempt" on its profile (frozen
 * on the order as items_tax_exempt) has its item lines sent as non-taxable, so the order's
 * item tax is 0; the commission and service fee lines are unaffected.
 */
export function itemTaxCodeFor(
  taxCode: string | null | undefined,
  itemsTaxExempt: boolean | null | undefined
): string | null | undefined {
  return itemsTaxExempt === true ? STRIPE_TAX_CODE_NONTAXABLE : taxCode;
}

export interface BuildCheckoutTaxParams {
  currency: string;
  orderItems: OrderTaxLineInput[];
  deliveryFee: number;
  discountAmount: number;
  /** Flat service fee, added after item discounts so a code cannot reduce it. */
  serviceFee?: number;
  /**
   * Net pricing (pricing_version 2): Rendasua's item commission. Item lines then carry the
   * MERCHANT price (item tax, owed by the business) and the commission is its own
   * general-services line (Rendasua's tax). Rendasua funds discounts, so the discount
   * reduces the commission line only; any excess is outside the tax calculation.
   * Undefined = legacy pricing (discount spread over item lines).
   */
  commissionAmount?: number | null;
  customerAddress?: StripeTaxCustomerAddress | null;
  sellerCountry?: string | null;
}

@Injectable()
export class StripeTaxCheckoutBuilderService {
  constructor(private readonly configService: ConfigService) {}

  private get config(): StripeConfig {
    return this.configService.get<StripeConfig>('stripe') as StripeConfig;
  }

  isTaxEnabledForCountry(countryCode?: string | null): boolean {
    if (!this.config.taxEnabled) return false;
    if (!countryCode) return false;
    return this.config.taxCountries.includes(countryCode.trim().toUpperCase());
  }

  buildLineItems(params: BuildCheckoutTaxParams): StripeCheckoutTaxLineItem[] {
    const items = params.orderItems.map((item) => ({
      name: item.name,
      unitAmount: this.toMinorUnits(item.unitPrice, params.currency),
      quantity: item.quantity,
      taxCode: item.taxCode?.trim() || STRIPE_TAX_CODE_GENERAL_TANGIBLE,
      reference: item.reference,
    }));

    if (params.commissionAmount != null) {
      const itemLines = items.filter((line) => line.unitAmount > 0 && line.quantity > 0);
      const commissionMinor = Math.max(
        0,
        this.toMinorUnits(params.commissionAmount, params.currency) -
          this.toMinorUnits(params.discountAmount || 0, params.currency)
      );
      const withCommission =
        commissionMinor > 0
          ? [
              ...itemLines,
              {
                name: 'Rendasua commission',
                unitAmount: commissionMinor,
                quantity: 1,
                taxCode: STRIPE_TAX_CODE_GENERAL_SERVICES,
                reference: COMMISSION_TAX_LINE_REFERENCE,
              },
            ]
          : itemLines;
      return this.appendServiceFee(withCommission, params.serviceFee, params.currency);
    }
    const discounted = this.applyProportionalDiscount(
      items,
      params.discountAmount,
      params.currency
    ).filter((line) => line.unitAmount > 0 && line.quantity > 0);
    return this.appendServiceFee(discounted, params.serviceFee, params.currency);
  }

  /**
   * Net pricing: the part of the discount larger than the commission. It is not in the
   * tax calculation (item tax stays on the full merchant price), so the PaymentIntent is
   * the calculation total minus this amount. 0 for legacy pricing.
   */
  discountOutsideTax(params: BuildCheckoutTaxParams): number {
    if (params.commissionAmount == null) return 0;
    const excess =
      this.toMinorUnits(params.discountAmount || 0, params.currency) -
      this.toMinorUnits(params.commissionAmount, params.currency);
    return excess > 0 ? this.fromMinorUnits(excess, params.currency) : 0;
  }

  private appendServiceFee(
    lines: StripeCheckoutTaxLineItem[],
    serviceFee: number | undefined,
    currency: string
  ): StripeCheckoutTaxLineItem[] {
    const amount = this.toMinorUnits(serviceFee ?? 0, currency);
    if (amount <= 0) return lines;
    return [
      ...lines,
      {
        name: 'Service fee',
        unitAmount: amount,
        quantity: 1,
        taxCode: STRIPE_TAX_CODE_GENERAL_SERVICES,
        reference: SERVICE_FEE_TAX_LINE_REFERENCE,
      },
    ];
  }

  /**
   * Hosted Checkout pre-tax coupon (the discount above the commission that delivery could
   * not absorb), spread over the taxable lines in proportion to their totals, largest
   * remainder first, so line totals still add up exactly. Sets `amount` (line total).
   */
  applyPreTaxCoupon(
    lines: StripeCheckoutTaxLineItem[],
    couponMinor: number
  ): StripeCheckoutTaxLineItem[] {
    const totals = lines.map((line) => line.amount ?? line.unitAmount * line.quantity);
    const base = totals.reduce((sum, t) => sum + t, 0);
    const coupon = Math.min(Math.max(0, Math.trunc(couponMinor) || 0), base);
    if (coupon <= 0 || base <= 0) return lines;
    const exact = totals.map((t) => (t * coupon) / base);
    const shares = exact.map((x) => Math.floor(x));
    let left = coupon - shares.reduce((sum, x) => sum + x, 0);
    const order = exact
      .map((x, idx) => ({ idx, frac: x - Math.floor(x) }))
      .sort((p, q) => q.frac - p.frac || p.idx - q.idx);
    for (const { idx } of order) {
      if (left <= 0) break;
      shares[idx] += 1;
      left -= 1;
    }
    return lines
      .map((line, idx) => ({ ...line, amount: totals[idx] - shares[idx] }))
      .filter((line) => (line.amount ?? 0) > 0);
  }

  /** Stripe Tax API: delivery is a shipping cost with a nontaxable code, so the fee is charged and not taxed. */
  buildShippingCostForTax(
    deliveryFee: number,
    currency: string
  ): { amount: number; taxCode: string } | null {
    if (deliveryFee <= 0) return null;
    const amount = this.toMinorUnits(deliveryFee, currency);
    if (amount <= 0) return null;
    return { amount, taxCode: STRIPE_TAX_CODE_NONTAXABLE };
  }

  private applyProportionalDiscount(
    lines: StripeCheckoutTaxLineItem[],
    discountAmount: number,
    currency: string
  ): StripeCheckoutTaxLineItem[] {
    if (discountAmount <= 0 || lines.length === 0) return lines;
    const subtotalMajor = lines.reduce(
      (sum, line) =>
        sum + (this.fromMinorUnits(line.unitAmount, currency) * line.quantity),
      0
    );
    if (subtotalMajor <= 0) return lines;
    const ratio = Math.min(1, discountAmount / subtotalMajor);
    return lines.map((line) => {
      const unitMajor = this.fromMinorUnits(line.unitAmount, currency);
      const discountedUnit = unitMajor * (1 - ratio);
      return {
        ...line,
        unitAmount: this.toMinorUnits(discountedUnit, currency),
      };
    });
  }

  toMinorUnits(amount: number, currency: string): number {
    const zeroDecimal = new Set(['XAF', 'XOF', 'JPY', 'KRW', 'VND', 'CLP']);
    if (zeroDecimal.has(currency.toUpperCase())) {
      return Math.round(amount);
    }
    return Math.round(amount * 100);
  }

  fromMinorUnits(amount: number, currency: string): number {
    const zeroDecimal = new Set(['XAF', 'XOF', 'JPY', 'KRW', 'VND', 'CLP']);
    if (zeroDecimal.has(currency.toUpperCase())) return amount;
    return amount / 100;
  }

  normalizeCountryCode(country: string | null | undefined): string | null {
    if (!country?.trim()) return null;
    const value = country.trim();
    if (value.length === 2) return value.toUpperCase();
    const map: Record<string, string> = {
      canada: 'CA',
      cameroon: 'CM',
      cameroun: 'CM',
      'united states': 'US',
      'united states of america': 'US',
    };
    return map[value.toLowerCase()] ?? value.slice(0, 2).toUpperCase();
  }

  addressFromRecord(address: {
    address_line_1: string;
    address_line_2?: string | null;
    city: string;
    state: string;
    postal_code: string;
    country: string;
  }): StripeTaxCustomerAddress | null {
    const country = this.normalizeCountryCode(address.country);
    if (!country) return null;
    return {
      line1: address.address_line_1,
      line2: address.address_line_2 ?? undefined,
      city: address.city,
      state: address.state,
      postal_code: address.postal_code,
      country,
    };
  }
}

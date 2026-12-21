import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Stripe from 'stripe';
import { StripeConfig } from '../config/configuration';
import { STRIPE_TAX_CODE_NONTAXABLE } from '../stripe-tax/stripe-tax.constants';
import {
  httpExceptionFromStripeError,
  usableCustomerEmail,
} from './stripe-http-error';
import { retryStripeIdempotencyInProgress } from './stripe-idempotency';

export interface CreateCheckoutSessionParams {
  amount: number;
  currency: string;
  description: string;
  reference: string;
  customerEmail?: string;
  successUrl: string;
  cancelUrl: string;
  metadata?: Record<string, string>;
  captureMethod?: 'automatic' | 'manual';
  /**
   * Tax-market orders: line items and tax we computed with a Stripe Tax Calculation.
   * Absent = one line for the amount (no tax).
   */
  computedTax?: HostedCheckoutComputedTax;
  /** Checkout page language (client preferred language). */
  locale?: 'en' | 'fr';
}

export interface StripeCheckoutTaxLineItem {
  name: string;
  unitAmount: number;
  quantity: number;
  taxCode: string;
  reference?: string;
  /** Line total in minor units when it is not unitAmount x quantity (pre-tax coupon share). */
  amount?: number;
}

/** What the buyer sees on hosted Checkout when we computed the tax ourselves. Minor units. */
export interface HostedCheckoutComputedTax {
  calculationId: string;
  /** Buyer-price item lines and the service fee. */
  lines: Array<{ name: string; unitAmount: number; quantity: number }>;
  /** The one Taxes line (Stripe Tax Calculation tax_amount_exclusive). */
  taxMinor: number;
  taxLabel?: string;
  /** Shipping option label ("Delivery" / "Livraison"). */
  deliveryLabel?: string;
  /** Checkout page language. */
  locale?: 'en' | 'fr';
  /** Delivery fee after it absorbed the discount above the commission. Never taxed. */
  shippingMinor: number;
  /** One amount-off coupon: lines minus the taxed base (commission discount + pre-tax coupon). */
  discountMinor: number;
}

export interface StripeTaxCustomerAddress {
  line1: string;
  line2?: string;
  city: string;
  state: string;
  postal_code: string;
  country: string;
}

export interface CreateTransferParams {
  amount: number;
  currency: string;
  destinationAccountId: string;
  reference: string;
  description?: string;
  metadata?: Record<string, string>;
}

export interface CreatePaymentIntentParams {
  amount: number;
  currency: string;
  description: string;
  reference: string;
  customerEmail?: string;
  metadata?: Record<string, string>;
  captureMethod?: 'automatic' | 'manual';
}

/** Per-request cap for the Stripe Tax calls made inline in capture/refund flows. */
export const STRIPE_TAX_REQUEST_TIMEOUT_MS = 8000;

@Injectable()
export class StripeService {
  private client: Stripe | null = null;

  constructor(private readonly configService: ConfigService) {}

  private get config(): StripeConfig {
    return this.configService.get<StripeConfig>('stripe') as StripeConfig;
  }

  private getClient(): Stripe {
    if (this.client) return this.client;
    const { secretKey, apiVersion } = this.config;
    if (!secretKey) {
      throw new Error('Stripe secret key is not configured');
    }
    this.client = new Stripe(secretKey, {
      apiVersion: apiVersion as Stripe.LatestApiVersion,
      typescript: true,
    });
    return this.client;
  }

  /** Smallest currency unit (Stripe expects cents for most currencies). */
  private toMinorUnits(amount: number, currency: string): number {
    const zeroDecimal = new Set(['XAF', 'XOF', 'JPY', 'KRW', 'VND', 'CLP']);
    if (zeroDecimal.has(currency.toUpperCase())) {
      return Math.round(amount);
    }
    return Math.round(amount * 100);
  }

  private fromMinorUnits(amount: number, currency: string): number {
    const zeroDecimal = new Set(['XAF', 'XOF', 'JPY', 'KRW', 'VND', 'CLP']);
    if (zeroDecimal.has(currency.toUpperCase())) return amount;
    return amount / 100;
  }

  private buildCheckoutShippingOption(
    deliveryFee: number | undefined,
    currency: string,
    displayName = 'Delivery'
  ): Stripe.Checkout.SessionCreateParams.ShippingOption | null {
    if (!deliveryFee || deliveryFee <= 0) return null;
    const amount = this.toMinorUnits(deliveryFee, currency);
    if (amount <= 0) return null;
    return {
      shipping_rate_data: {
        type: 'fixed_amount',
        fixed_amount: { amount, currency: currency.toLowerCase() },
        display_name: displayName,
        tax_behavior: 'exclusive',
        tax_code: STRIPE_TAX_CODE_NONTAXABLE,
      },
    };
  }

  async createCheckoutSession(
    params: CreateCheckoutSessionParams
  ): Promise<Stripe.Checkout.Session> {
    const captureMethod = params.captureMethod ?? 'automatic';
    const tax = params.computedTax;
    const currency = params.currency.toLowerCase();
    const lineItems = tax
      ? this.computedTaxLineItems(tax, currency)
      : [
          {
            quantity: 1,
            price_data: {
              currency,
              unit_amount: this.toMinorUnits(params.amount, params.currency),
              product_data: { name: params.description },
            },
          },
        ];

    const metadata = {
      reference: params.reference,
      ...params.metadata,
      ...(tax ? { stripe_tax_calculation_id: tax.calculationId } : {}),
    };
    const sessionParams: Stripe.Checkout.SessionCreateParams = {
      mode: 'payment',
      success_url: params.successUrl,
      cancel_url: params.cancelUrl,
      client_reference_id: params.reference,
      customer_email: usableCustomerEmail(params.customerEmail),
      line_items: lineItems,
      metadata,
    };

    sessionParams.payment_intent_data = {
      capture_method: captureMethod,
      // The calculation id rides on the PaymentIntent exactly like PaymentSheet, so the
      // capture / webhook finalizer creates the Stripe Tax transaction from it.
      metadata: tax
        ? { ...(params.metadata ?? {}), stripe_tax_calculation_id: tax.calculationId }
        : params.metadata,
    };

    if (tax) {
      const shippingCost = this.buildCheckoutShippingOption(
        this.fromMinorUnits(tax.shippingMinor, params.currency),
        params.currency,
        tax.deliveryLabel
      );
      if (shippingCost) sessionParams.shipping_options = [shippingCost];
      if (tax.discountMinor > 0) {
        const couponId = await this.createOnceCoupon(
          params.reference,
          params.currency,
          tax.discountMinor
        );
        sessionParams.discounts = [{ coupon: couponId }];
      }
    }

    const locale = params.locale ?? tax?.locale;
    if (locale) sessionParams.locale = locale;

    return this.createCheckoutSessionOnStripe(sessionParams, params.reference);
  }

  /**
   * Hosted Checkout with tax we computed (Stripe Tax Calculation, as PaymentSheet does):
   * buyer-price item lines, the service fee, and one Taxes line. automatic_tax stays off.
   */
  private computedTaxLineItems(
    tax: HostedCheckoutComputedTax,
    currency: string
  ): Stripe.Checkout.SessionCreateParams.LineItem[] {
    const lines = tax.lines
      .filter((line) => line.unitAmount > 0 && line.quantity > 0)
      .map((line) => ({
        quantity: line.quantity,
        price_data: {
          currency,
          unit_amount: line.unitAmount,
          product_data: { name: line.name },
        },
      }));
    if (tax.taxMinor > 0) {
      lines.push({
        quantity: 1,
        price_data: {
          currency,
          unit_amount: tax.taxMinor,
          product_data: { name: tax.taxLabel || 'Taxes' },
        },
      });
    }
    return lines;
  }

  /**
   * One-time amount-off coupon for the discount shown on Checkout. The key includes the
   * amount, so a rebuilt session with another discount gets its own coupon.
   */
  private async createOnceCoupon(
    reference: string,
    currency: string,
    amountMinor: number
  ): Promise<string> {
    try {
      const coupon = await this.getClient().coupons.create(
        {
          amount_off: amountMinor,
          currency: currency.toLowerCase(),
          duration: 'once',
          name: 'Discount',
          metadata: { reference },
        },
        {
          idempotencyKey: `coupon_${reference}_${currency.toLowerCase()}_${amountMinor}`,
        }
      );
      return coupon.id;
    } catch (error: any) {
      throw httpExceptionFromStripeError(error);
    }
  }

  private async createCheckoutSessionOnStripe(
    sessionParams: Stripe.Checkout.SessionCreateParams,
    reference: string
  ): Promise<Stripe.Checkout.Session> {
    try {
      return await this.getClient().checkout.sessions.create(sessionParams, {
        idempotencyKey: `checkout_${reference}`,
      });
    } catch (error: any) {
      throw httpExceptionFromStripeError(error);
    }
  }

  async listAllTaxCodes(): Promise<Stripe.TaxCode[]> {
    const client = this.getClient();
    const all: Stripe.TaxCode[] = [];
    let startingAfter: string | undefined;
    for (;;) {
      const page = await client.taxCodes.list({
        limit: 100,
        ...(startingAfter ? { starting_after: startingAfter } : {}),
      });
      all.push(...page.data);
      if (!page.has_more || page.data.length === 0) break;
      startingAfter = page.data[page.data.length - 1].id;
    }
    return all;
  }

  async retrieveCheckoutSessionExpanded(
    sessionId: string
  ): Promise<Stripe.Checkout.Session> {
    return this.getClient().checkout.sessions.retrieve(sessionId, {
      expand: ['line_items', 'line_items.data.price.product', 'total_details.breakdown'],
    });
  }

  /** Every Checkout line item with product metadata (item vs commission vs service fee). */
  async listCheckoutSessionLineItems(sessionId: string): Promise<Stripe.LineItem[]> {
    const all: Stripe.LineItem[] = [];
    let startingAfter: string | undefined;
    for (;;) {
      const page = await this.getClient().checkout.sessions.listLineItems(sessionId, {
        limit: 100,
        expand: ['data.price.product'],
        ...(startingAfter ? { starting_after: startingAfter } : {}),
      });
      all.push(...page.data);
      if (!page.has_more || page.data.length === 0) break;
      startingAfter = page.data[page.data.length - 1].id;
    }
    return all;
  }

  async createTaxCalculation(params: {
    currency: string;
    customerAddress: StripeTaxCustomerAddress;
    lineItems: StripeCheckoutTaxLineItem[];
    shippingCost?: { amount: number; taxCode: string } | null;
  }): Promise<Stripe.Tax.Calculation> {
    return this.getClient().tax.calculations.create({
      currency: params.currency.toLowerCase(),
      customer_details: {
        address: params.customerAddress,
        address_source: 'shipping',
      },
      line_items: params.lineItems.map((line) => ({
        amount: line.amount ?? line.unitAmount * line.quantity,
        reference: line.reference ?? line.name,
        tax_code: line.taxCode,
        tax_behavior: 'exclusive',
      })),
      ...(params.shippingCost
        ? {
            shipping_cost: {
              amount: params.shippingCost.amount,
              tax_code: params.shippingCost.taxCode,
            },
          }
        : {}),
      // Per-line tax (item lines vs Rendasua commission / service fee lines).
      expand: ['line_items'],
    });
  }

  /**
   * `posted_at` is deliberately omitted: Stripe defaults it to now, so a late finalization
   * (heal / reconcile) lands in the CURRENT tax period (decision 2026-10-28).
   */
  async createTaxTransactionFromCalculation(
    calculationId: string,
    reference: string,
    idempotencyKey?: string
  ): Promise<Stripe.Tax.Transaction> {
    return this.getClient().tax.transactions.createFromCalculation(
      {
        calculation: calculationId,
        reference,
      },
      { ...(idempotencyKey ? { idempotencyKey } : {}), timeout: STRIPE_TAX_REQUEST_TIMEOUT_MS }
    );
  }

  /**
   * Reverse (fully or partially) a Stripe Tax transaction. `flatAmountMinor` is the
   * positive tax-inclusive amount; Stripe takes it negative. `reference` must be unique
   * across all Stripe Tax transactions.
   */
  async createTaxReversal(params: {
    originalTransactionId: string;
    mode: 'full' | 'partial';
    flatAmountMinor?: number;
    reference: string;
    idempotencyKey: string;
    metadata?: Record<string, string>;
  }): Promise<Stripe.Tax.Transaction> {
    return this.getClient().tax.transactions.createReversal(
      {
        original_transaction: params.originalTransactionId,
        mode: params.mode,
        reference: params.reference,
        ...(params.mode === 'partial'
          ? { flat_amount: -Math.abs(params.flatAmountMinor ?? 0) }
          : {}),
        ...(params.metadata ? { metadata: params.metadata } : {}),
      },
      {
        idempotencyKey: params.idempotencyKey,
        timeout: STRIPE_TAX_REQUEST_TIMEOUT_MS,
      }
    );
  }

  async retrieveTaxCalculation(
    calculationId: string
  ): Promise<Stripe.Tax.Calculation> {
    return this.getClient().tax.calculations.retrieve(calculationId, undefined, {
      timeout: STRIPE_TAX_REQUEST_TIMEOUT_MS,
    });
  }

  /**
   * Create a PaymentIntent on the platform account for native client SDKs
   * (e.g. the mobile PaymentSheet). Mirrors the Checkout session settlement:
   * payment lands on the platform, wallets are credited via the webhook.
   */
  async updatePaymentIntentAmount(
    paymentIntentId: string,
    amount: number,
    currency: string,
    idempotencyKey: string
  ): Promise<Stripe.PaymentIntent> {
    return this.getClient().paymentIntents.update(
      paymentIntentId,
      { amount: this.toMinorUnits(amount, currency) },
      { idempotencyKey }
    );
  }

  async updatePaymentIntentMetadata(
    paymentIntentId: string,
    metadata: Record<string, string>,
    idempotencyKey: string
  ): Promise<Stripe.PaymentIntent> {
    return this.getClient().paymentIntents.update(
      paymentIntentId,
      { metadata },
      { idempotencyKey }
    );
  }

  async createPaymentIntent(
    params: CreatePaymentIntentParams
  ): Promise<Stripe.PaymentIntent> {
    try {
      return await this.getClient().paymentIntents.create(
        this.buildPaymentIntentCreateParams(params),
        { idempotencyKey: `pi_${params.reference}` }
      );
    } catch (error: any) {
      throw httpExceptionFromStripeError(error);
    }
  }

  private buildPaymentIntentCreateParams(
    params: CreatePaymentIntentParams
  ): Stripe.PaymentIntentCreateParams {
    const receiptEmail = usableCustomerEmail(params.customerEmail);
    return {
      amount: this.toMinorUnits(params.amount, params.currency),
      currency: params.currency.toLowerCase(),
      description: params.description,
      ...(receiptEmail ? { receipt_email: receiptEmail } : {}),
      capture_method: params.captureMethod ?? 'automatic',
      automatic_payment_methods: { enabled: true },
      metadata: { reference: params.reference, ...params.metadata },
    };
  }

  async capturePaymentIntent(
    paymentIntentId: string,
    idempotencyKey: string,
    partialCapture?: { amount: number; currency: string }
  ): Promise<Stripe.PaymentIntent> {
    const params: Stripe.PaymentIntentCaptureParams = partialCapture
      ? {
          amount_to_capture: this.toMinorUnits(
            partialCapture.amount,
            partialCapture.currency
          ),
        }
      : {};
    return this.getClient().paymentIntents.capture(paymentIntentId, params, {
      idempotencyKey,
    });
  }

  async cancelPaymentIntent(
    paymentIntentId: string,
    idempotencyKey: string
  ): Promise<Stripe.PaymentIntent> {
    return this.getClient().paymentIntents.cancel(
      paymentIntentId,
      {},
      { idempotencyKey }
    );
  }

  async retrieveCheckoutSession(
    sessionId: string
  ): Promise<Stripe.Checkout.Session> {
    return this.getClient().checkout.sessions.retrieve(sessionId);
  }

  async retrievePaymentIntent(
    paymentIntentId: string,
    expand?: string[]
  ): Promise<Stripe.PaymentIntent> {
    return this.getClient().paymentIntents.retrieve(
      paymentIntentId,
      expand?.length ? { expand } : undefined
    );
  }

  async expireCheckoutSession(
    sessionId: string
  ): Promise<Stripe.Checkout.Session> {
    return this.getClient().checkout.sessions.expire(sessionId);
  }

  constructEvent(
    payload: Buffer | string,
    signature: string,
    source: 'payments' | 'connect'
  ): Stripe.Event {
    const secret =
      source === 'connect'
        ? this.config.connectWebhookSecret
        : this.config.webhookSecret;
    if (!secret) {
      throw new Error(`Stripe ${source} webhook secret is not configured`);
    }
    return this.getClient().webhooks.constructEvent(payload, signature, secret);
  }

  async createExpressAccount(params: {
    country: string;
    email?: string;
    userId: string;
    firstName?: string;
    lastName?: string;
    phone?: string;
    businessName?: string;
  }): Promise<Stripe.Account> {
    const createParams = this.buildExpressAccountCreateParams(params);
    return retryStripeIdempotencyInProgress(
      () =>
        this.getClient().accounts.create(createParams, {
          idempotencyKey: `connect_account_${params.userId}`,
        }),
      (ms) => this.delay(ms)
    );
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  private buildExpressAccountCreateParams(params: {
    country: string;
    email?: string;
    userId: string;
    firstName?: string;
    lastName?: string;
    phone?: string;
    businessName?: string;
  }): Stripe.AccountCreateParams {
    const createParams: Stripe.AccountCreateParams = {
      type: 'express',
      country: params.country,
      email: params.email,
      business_type: 'individual',
      business_profile: this.buildBusinessProfilePrefill(params.businessName),
      individual: this.buildIndividualPrefill(params),
      capabilities: {
        card_payments: { requested: true },
        transfers: { requested: true },
      },
      metadata: { userId: params.userId },
    };
    return createParams;
  }

  /** Platform defaults shown during Connect onboarding for all environments. */
  private buildBusinessProfilePrefill(
    businessName?: string
  ): Stripe.AccountCreateParams.BusinessProfile {
    return {
      url: 'https://www.rendasua.com',
      product_description: 'Sell my stock online',
      // Specialty retail / miscellaneous — covers general goods sold via Rendasua.
      mcc: '5999',
      ...(businessName ? { name: businessName } : {}),
    };
  }

  private buildIndividualPrefill(params: {
    country: string;
    email?: string;
    firstName?: string;
    lastName?: string;
    phone?: string;
  }): Stripe.AccountCreateParams.Individual {
    const individual: Stripe.AccountCreateParams.Individual = {
      email: params.email,
      first_name: params.firstName,
      last_name: params.lastName,
    };
    if (params.phone?.startsWith('+')) {
      individual.phone = params.phone;
    }
    if (this.shouldPrefillDevConnectData()) {
      Object.assign(individual, this.buildDevIndividualPrefill(params.country));
    }
    return individual;
  }

  /** Non-production only: speed up Connect test onboarding with Stripe test tokens. */
  private shouldPrefillDevConnectData(): boolean {
    const nodeEnv =
      this.configService.get<string>('app.nodeEnv') || 'development';
    return nodeEnv !== 'production';
  }

  /**
   * Stripe test magic values: DOB 1901-01-01 and line1 `address_full_match`
   * (Canada / Quebec defaults when the connected account country is CA).
   */
  private buildDevIndividualPrefill(
    country: string
  ): Stripe.AccountCreateParams.Individual {
    const code = country.toUpperCase();
    const dob = { day: 1, month: 1, year: 1901 };
    if (code === 'CA') {
      return {
        dob,
        address: {
          line1: 'address_full_match',
          city: 'Montreal',
          state: 'QC',
          postal_code: 'H2Y1C6',
          country: 'CA',
        },
      };
    }
    return {
      dob,
      address: {
        line1: 'address_full_match',
        city: 'San Francisco',
        state: code === 'US' ? 'CA' : undefined,
        postal_code: code === 'US' ? '94111' : 'A1A1A1',
        country: code,
      },
    };
  }

  async createAccountLink(
    accountId: string,
    refreshUrl: string,
    returnUrl: string
  ): Promise<Stripe.AccountLink> {
    return this.getClient().accountLinks.create({
      account: accountId,
      refresh_url: refreshUrl,
      return_url: returnUrl,
      type: 'account_onboarding',
    });
  }

  async createLoginLink(accountId: string): Promise<Stripe.LoginLink> {
    return this.getClient().accounts.createLoginLink(accountId);
  }

  async retrieveAccount(accountId: string): Promise<Stripe.Account> {
    return this.getClient().accounts.retrieve(accountId);
  }

  async createTransfer(
    params: CreateTransferParams
  ): Promise<Stripe.Transfer> {
    return this.getClient().transfers.create(
      {
        amount: this.toMinorUnits(params.amount, params.currency),
        currency: params.currency.toLowerCase(),
        destination: params.destinationAccountId,
        description: params.description,
        metadata: { reference: params.reference, ...params.metadata },
      },
      { idempotencyKey: `transfer_${params.reference}` }
    );
  }

  async createTransferReversal(
    transferId: string,
    idempotencyKey?: string
  ): Promise<Stripe.TransferReversal> {
    return this.getClient().transfers.createReversal(
      transferId,
      {},
      {
        idempotencyKey: idempotencyKey ?? `reversal_${transferId}`,
      }
    );
  }

  async createRefund(params: {
    paymentIntentId: string;
    amount?: number;
    reason?: Stripe.RefundCreateParams.Reason;
    metadata?: Record<string, string>;
    idempotencyKey?: string;
  }): Promise<Stripe.Refund> {
    const refundParams: Stripe.RefundCreateParams = {
      payment_intent: params.paymentIntentId,
      reason: params.reason || 'requested_by_customer',
      metadata: params.metadata,
    };

    if (params.amount !== undefined) {
      refundParams.amount = params.amount;
    }

    const idempotencyKey =
      params.idempotencyKey ??
      `refund_${params.metadata?.orderId ?? params.paymentIntentId}`;
    return this.getClient().refunds.create(refundParams, { idempotencyKey });
  }
}

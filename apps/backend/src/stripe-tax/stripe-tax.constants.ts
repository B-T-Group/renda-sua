/** Stripe Tax Code: General - Tangible Goods (default for marketplace items). */
export const STRIPE_TAX_CODE_GENERAL_TANGIBLE = 'txcd_99999999';

/** Stripe Tax Code: Food for Immediate Consumption (prepared / heated food and meals; cooked-food items). */
export const STRIPE_TAX_CODE_PREPARED_FOOD = 'txcd_40060003';

/**
 * Stripe Tax codes for packaged alcoholic beverages (docs.stripe.com/tax/tax-codes, Food and
 * beverages): beer / malt beverage, spirits (vodka, gin, whiskey, rum, …) and wine.
 */
export const STRIPE_TAX_CODE_ALCOHOL_BEER = 'txcd_41020001';
export const STRIPE_TAX_CODE_ALCOHOL_SPIRITS = 'txcd_41020002';
export const STRIPE_TAX_CODE_ALCOHOL_WINE = 'txcd_41020003';

/** Stripe Tax code for a general service (the Rendasua service fee). */
export const STRIPE_TAX_CODE_GENERAL_SERVICES = 'txcd_10000000';

/** Stripe Tax code that collects no tax. Delivery fees use this so the fee is charged untaxed. */
export const STRIPE_TAX_CODE_NONTAXABLE = 'txcd_00000000';

/**
 * `void`: tax was estimated at checkout but the order was cancelled/expired before
 * the payment was captured, so no tax was ever collected.
 */
export type OrderTaxStatus = 'none' | 'estimated' | 'finalized' | 'void';

export interface StripeTaxCodeRow {
  id: string;
  name: string;
  description: string | null;
  requirements: Record<string, unknown> | null;
  group_name: string | null;
  is_active: boolean;
  synced_at: string;
}

export interface MerchantStripeTaxCodeDto {
  id: string;
  name: string;
  description: string | null;
  groupName: string | null;
}

export interface StripeCheckoutTaxLineItem {
  name: string;
  unitAmount: number;
  quantity: number;
  taxCode: string;
  reference?: string;
}

export interface StripeTaxAddress {
  line1: string;
  line2?: string;
  city: string;
  state: string;
  postal_code: string;
  country: string;
}

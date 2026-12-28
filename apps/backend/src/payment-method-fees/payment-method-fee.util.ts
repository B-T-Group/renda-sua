import { roundToMinor } from '../commissions/money-rounding';

export type CollectionFeeBearer = 'PLATFORM' | 'MERCHANT' | 'CUSTOMER';
export type DisbursementFeeBearer = 'PLATFORM' | 'MERCHANT';
export type PaymentFeeDirection = 'COLLECTION' | 'DISBURSEMENT';

export const COLLECTION_FEE_BEARERS: readonly CollectionFeeBearer[] = [
  'PLATFORM',
  'MERCHANT',
  'CUSTOMER',
];

export const DISBURSEMENT_FEE_BEARERS: readonly DisbursementFeeBearer[] = [
  'PLATFORM',
  'MERCHANT',
];

export interface PaymentMethodFeeConfig {
  id: string;
  countryCode: string;
  provider: string;
  network: string;
  currency: string;
  collectionFeeBearer: CollectionFeeBearer;
  disbursementFeeBearer: DisbursementFeeBearer;
  collectionFeeRateBps: number;
  disbursementFeeRateBps: number;
  collectionFixedFee: number;
  collectionMinFee: number | null;
  collectionMaxFee: number | null;
  disbursementFixedFee: number;
  disbursementMinFee: number | null;
  disbursementMaxFee: number | null;
  isActive: boolean;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  updatedBy: string | null;
}

export interface ComputePaymentMethodFeeInput {
  amount: number;
  currency: string;
  rateBps: number;
  fixedFee?: number | null;
  minFee?: number | null;
  maxFee?: number | null;
  /** When true (e.g. payout deduction), fee is capped at amount so net never goes negative. */
  capAtAmount?: boolean;
}

export interface ComputedPaymentMethodFee {
  feeAmount: number;
  grossAmount: number;
  netAmount: number;
  rateBps: number;
  fixedFee: number;
}

export interface ResolvedCollectionFee extends ComputedPaymentMethodFee {
  configId: string;
  bearer: CollectionFeeBearer;
  direction: 'COLLECTION';
}

export interface ResolvedDisbursementFee extends ComputedPaymentMethodFee {
  configId: string;
  bearer: DisbursementFeeBearer;
  direction: 'DISBURSEMENT';
}

export interface NetMarginPreviewInput {
  itemCommissionBps: number;
  collectionFeeRateBps: number;
  collectionFeeBearer: CollectionFeeBearer;
  disbursementFeeRateBps: number;
  disbursementFeeBearer: DisbursementFeeBearer;
}

export interface NetMarginPreview {
  itemCommissionBps: number;
  platformCollectionCostBps: number;
  platformDisbursementCostBps: number;
  totalPlatformPaymentCostBps: number;
  netMarginBps: number;
}

/**
 * Pure payment method fee calculation using currency minor-unit rounding.
 * Computes roundToMinor(amount * rateBps / 10000 + fixedFee), clamps to [minFee, maxFee]
 * when configured, and optionally caps at amount (for deductions).
 */
export function computePaymentMethodFee(
  input: ComputePaymentMethodFeeInput
): ComputedPaymentMethodFee {
  const grossAmount = roundToMinor(
    Number.isFinite(input.amount) && input.amount > 0 ? input.amount : 0,
    input.currency
  );
  const rateBps =
    Number.isFinite(input.rateBps) && input.rateBps > 0
      ? Math.min(10000, Math.round(input.rateBps))
      : 0;
  const fixedFee =
    input.fixedFee != null && Number.isFinite(Number(input.fixedFee)) && Number(input.fixedFee) > 0
      ? roundToMinor(Number(input.fixedFee), input.currency)
      : 0;

  if (grossAmount <= 0) {
    return {
      feeAmount: 0,
      grossAmount: 0,
      netAmount: 0,
      rateBps,
      fixedFee,
    };
  }

  const rawPercent = (grossAmount * rateBps) / 10000;
  let feeAmount = roundToMinor(rawPercent + fixedFee, input.currency);

  if (
    input.minFee != null &&
    Number.isFinite(Number(input.minFee)) &&
    Number(input.minFee) >= 0
  ) {
    const minClamped = roundToMinor(Number(input.minFee), input.currency);
    if (feeAmount < minClamped) {
      feeAmount = minClamped;
    }
  }

  if (
    input.maxFee != null &&
    Number.isFinite(Number(input.maxFee)) &&
    Number(input.maxFee) >= 0
  ) {
    const maxClamped = roundToMinor(Number(input.maxFee), input.currency);
    if (feeAmount > maxClamped) {
      feeAmount = maxClamped;
    }
  }

  if (input.capAtAmount && feeAmount > grossAmount) {
    feeAmount = grossAmount;
  }

  const netAmount = roundToMinor(Math.max(0, grossAmount - feeAmount), input.currency);

  return {
    feeAmount,
    grossAmount,
    netAmount,
    rateBps,
    fixedFee,
  };
}

/**
 * Computes Rendasua's effective net margin in basis points after subtracting
 * any payment method fees borne by PLATFORM.
 */
export function computeNetMarginPreview(
  input: NetMarginPreviewInput
): NetMarginPreview {
  const platformCollectionCostBps =
    input.collectionFeeBearer === 'PLATFORM' ? input.collectionFeeRateBps : 0;
  const platformDisbursementCostBps =
    input.disbursementFeeBearer === 'PLATFORM' ? input.disbursementFeeRateBps : 0;
  const totalPlatformPaymentCostBps =
    platformCollectionCostBps + platformDisbursementCostBps;
  return {
    itemCommissionBps: input.itemCommissionBps,
    platformCollectionCostBps,
    platformDisbursementCostBps,
    totalPlatformPaymentCostBps,
    netMarginBps: input.itemCommissionBps - totalPlatformPaymentCostBps,
  };
}

/**
 * Best-effort ISO-2 country inference from provider when caller did not pass countryCode.
 */
export function inferCountryCodeFromProvider(
  provider: string | null | undefined,
  currency?: string | null
): string | null {
  const p = (provider ?? '').trim().toLowerCase();
  if (p === 'freemopay' || p === 'mtn' || p === 'orange') return 'CM';
  if (p === 'mypvit' || p === 'airtel' || p === 'moov') return 'GA';
  if (p === 'fedapay') return 'TG';
  if (p === 'pawapay') {
    const c = (currency ?? '').trim().toUpperCase();
    if (c === 'CDF' || c === 'USD') return 'CD';
  }
  if (p === 'stripe') {
    const c = (currency ?? '').trim().toUpperCase();
    if (c === 'CAD') return 'CA';
  }
  return null;
}

export function normalizeFeeCountry(countryCode: string | null | undefined): string {
  return (countryCode ?? '').trim().toUpperCase();
}

export function normalizeFeeProvider(provider: string | null | undefined): string {
  return (provider ?? '').trim().toLowerCase();
}

export function normalizeFeeNetwork(network: string | null | undefined): string {
  const trimmed = (network ?? '').trim().toUpperCase();
  return trimmed || 'DEFAULT';
}

export function normalizeFeeCurrency(currency: string | null | undefined): string {
  return (currency ?? '').trim().toUpperCase();
}

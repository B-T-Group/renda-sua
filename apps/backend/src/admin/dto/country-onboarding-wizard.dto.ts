export type CountryOnboardingExistingPolicy = 'preserve' | 'update';
export type CountryOnboardingLaunchStatus = 'preview' | 'live';
export type CountryOnboardingDiffGroup =
  | 'country'
  | 'pricing'
  | 'delivery'
  | 'payments';
export type CountryOnboardingDiffAction =
  | 'Create'
  | 'Unchanged'
  | 'Keep existing'
  | 'Update'
  | 'Reuse shared';

export interface OnboardCountryCommissionsDto {
  itemPercent: number;
  restaurantPercent: number;
}

export interface OnboardCountryTaxDto {
  collectTax: boolean;
  ratePercent: number;
}

export interface OnboardCountryDeliveryDto {
  enabled: boolean;
  baseFee: number;
  perKmFee: number;
  maxDeliveryFee: number;
  fastDeliveryFee: number;
  failedDeliveryFee: number;
  freeDeliveryCommissionThreshold?: number;
  availabilityRadiusKm?: number;
  fastDeliverySlaHours?: number;
}

export interface OnboardCountryCashOnPickupDto {
  enabled: boolean;
  maxOrderAmount: number | null;
}

export interface OnboardCountryRequestDto {
  dryRun?: boolean;
  countryCode: string;
  countryName: string;
  countryAliases?: string[];
  existingPolicy?: CountryOnboardingExistingPolicy;
  launchStatus: CountryOnboardingLaunchStatus;
  currency: string;
  dialCode: string;
  defaultLanguage: 'en' | 'fr';
  timezone: string;
  marketRegion: 'africa' | 'other';
  regions: string[];
  postalCodeRequired: boolean;
  commissions: OnboardCountryCommissionsDto;
  serviceFee: number;
  tax: OnboardCountryTaxDto;
  delivery: OnboardCountryDeliveryDto;
  cashOnPickup: OnboardCountryCashOnPickupDto;
  mobileMoneyProvider?: string | null;
  boostEnabled?: boolean;
  previewToken?: string;
}

export interface CountryOnboardingDiffRow {
  id: string;
  table: string;
  group: CountryOnboardingDiffGroup;
  count: number;
  value: string;
  action: CountryOnboardingDiffAction;
  before?: string;
}

export interface CountryOnboardingReadinessCheck {
  id: string;
  label: string;
  status: 'ready' | 'warning' | 'blocked';
  detail: string;
}

export interface OnboardCountryResponseDto {
  dryRun: boolean;
  replayed?: boolean;
  countryCode: string;
  countryName: string;
  paymentRail: 'stripe' | 'mobile_money' | 'cash_only';
  cashAtPickupEnabled: boolean;
  launchStatus: 'preview' | 'live' | 'paused';
  previewToken: string;
  validationErrors: string[];
  diffRows: CountryOnboardingDiffRow[];
  counts: {
    create: number;
    update: number;
    keepExisting: number;
    unchanged: number;
    reuseShared: number;
  };
  readinessChecks: CountryOnboardingReadinessCheck[];
  runId?: string;
}

export interface CountryOnboardingRunSummaryDto {
  id: string;
  countryCode: string;
  action: 'onboard' | 'launch' | 'pause' | 'rollback';
  status: 'committed' | 'rolled_back' | 'failed';
  existingPolicy: string;
  launchStatus: string;
  actorUserId: string | null;
  createdAt: string;
}

import type { PaymentMethodFeeConfig } from '../../payment-method-fees/payment-method-fee.util';

export interface AdminCountrySummaryDto {
  countryCode: string;
  countryName: string;
  defaultCurrency: string;
  dialCode: string | null;
  defaultLanguage: 'en' | 'fr';
  timezone: string;
  marketRegion: 'africa' | 'other';
  paymentRail: 'stripe' | 'mobile_money' | 'cash_only';
  verificationFlow: 'stripe_connect' | 'national_id';
  launchStatus: 'preview' | 'live' | 'paused';
  signupEnabled: boolean;
  postalCodeRequired: boolean;
  boostEnabled: boolean;
  cashAtPickupEnabled: boolean;
  maxCashOrderAmount: number | null;
  regionsCount: number;
  activeRegionsCount: number;
  latestRun: CountryOnboardingRunSummaryDto | null;
  defaultItemCommissionBps?: number;
  paymentMethodFees?: PaymentMethodFeeConfig[];
}

import { useCallback, useState } from 'react';
import { useApiClient } from './useApiClient';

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

export interface OnboardCountryPayload {
  dryRun: boolean;
  countryCode: string;
  countryName: string;
  existingPolicy: CountryOnboardingExistingPolicy;
  launchStatus: CountryOnboardingLaunchStatus;
  currency: string;
  dialCode: string;
  defaultLanguage: 'en' | 'fr';
  timezone: string;
  marketRegion: 'africa' | 'other';
  regions: string[];
  postalCodeRequired: boolean;
  commissions: { itemPercent: number; restaurantPercent: number };
  serviceFee: number;
  tax: { collectTax: boolean; ratePercent: number };
  delivery: {
    enabled: boolean;
    baseFee: number;
    perKmFee: number;
    maxDeliveryFee: number;
    fastDeliveryFee: number;
    failedDeliveryFee: number;
  };
  cashOnPickup: { enabled: boolean; maxOrderAmount: number | null };
  mobileMoneyProvider: string | null;
  boostEnabled: boolean;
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

export interface OnboardCountryResult {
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

export interface AdminCountrySummary {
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
  latestRun: {
    id: string;
    action: string;
    status: string;
    createdAt: string;
  } | null;
}

function generateIdempotencyKey(prefix: string, countryCode: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}:${countryCode.toUpperCase()}:${rand}`;
}

export function useCountryOnboardingWizard() {
  const apiClient = useApiClient();
  const [countries, setCountries] = useState<AdminCountrySummary[]>([]);
  const [loadingCountries, setLoadingCountries] = useState(false);
  const [preview, setPreview] = useState<OnboardCountryResult | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [lifecycleBusyCode, setLifecycleBusyCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchCountries = useCallback(async () => {
    setLoadingCountries(true);
    setError(null);
    try {
      const res = await apiClient.get<{
        success: boolean;
        countries?: AdminCountrySummary[];
      }>('/admin/countries');
      setCountries(res.data.countries ?? []);
    } catch (err: any) {
      setError(
        err?.response?.data?.message ||
          err?.message ||
          'Failed to load configured countries'
      );
    } finally {
      setLoadingCountries(false);
    }
  }, [apiClient]);

  const runDryRun = useCallback(
    async (
      payload: Omit<OnboardCountryPayload, 'dryRun' | 'previewToken'>
    ): Promise<OnboardCountryResult | null> => {
      setLoadingPreview(true);
      setError(null);
      try {
        const res = await apiClient.post<{
          success: boolean;
          data?: OnboardCountryResult;
        }>('/admin/countries/onboard', { ...payload, dryRun: true });
        if (res.data.data) {
          setPreview(res.data.data);
          return res.data.data;
        }
        return null;
      } catch (err: any) {
        setError(
          err?.response?.data?.message ||
            err?.message ||
            'Failed to run country onboarding preview'
        );
        return null;
      } finally {
        setLoadingPreview(false);
      }
    },
    [apiClient]
  );

  const commitOnboarding = useCallback(
    async (
      payload: Omit<OnboardCountryPayload, 'dryRun'>
    ): Promise<OnboardCountryResult | null> => {
      setCommitting(true);
      setError(null);
      try {
        const idemKey = generateIdempotencyKey('onboard', payload.countryCode);
        const res = await apiClient.post<{
          success: boolean;
          data?: OnboardCountryResult;
        }>(
          '/admin/countries/onboard',
          { ...payload, dryRun: false },
          { headers: { 'Idempotency-Key': idemKey } }
        );
        if (res.data.data) {
          setPreview(res.data.data);
          await fetchCountries();
          return res.data.data;
        }
        return null;
      } catch (err: any) {
        setError(
          err?.response?.data?.message ||
            err?.message ||
            'Failed to create country configuration'
        );
        return null;
      } finally {
        setCommitting(false);
      }
    },
    [apiClient, fetchCountries]
  );

  const runLifecycleAction = useCallback(
    async (
      countryCode: string,
      action: 'launch' | 'pause' | 'rollback'
    ): Promise<boolean> => {
      setLifecycleBusyCode(countryCode);
      setError(null);
      try {
        const idemKey = generateIdempotencyKey(action, countryCode);
        await apiClient.post(
          `/admin/countries/${countryCode.toUpperCase()}/${action}`,
          {},
          { headers: { 'Idempotency-Key': idemKey } }
        );
        await fetchCountries();
        return true;
      } catch (err: any) {
        setError(
          err?.response?.data?.message ||
            err?.message ||
            `Failed to ${action} country ${countryCode}`
        );
        return false;
      } finally {
        setLifecycleBusyCode(null);
      }
    },
    [apiClient, fetchCountries]
  );

  return {
    countries,
    loadingCountries,
    preview,
    setPreview,
    loadingPreview,
    committing,
    lifecycleBusyCode,
    error,
    setError,
    fetchCountries,
    runDryRun,
    commitOnboarding,
    runLifecycleAction,
  };
}

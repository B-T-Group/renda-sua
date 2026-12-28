import { AxiosInstance } from 'axios';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useApiClient } from './useApiClient';

export type CollectionFeeBearer = 'PLATFORM' | 'MERCHANT' | 'CUSTOMER';
export type DisbursementFeeBearer = 'PLATFORM' | 'MERCHANT';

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

export interface PaymentMethodFeeInput {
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
}

export type PaymentMethodFeeUpdate = Omit<
  PaymentMethodFeeInput,
  'countryCode' | 'provider' | 'network' | 'currency'
>;

export interface FeeForm {
  id: string | null;
  countryCode: string;
  provider: string;
  network: string;
  currency: string;
  collectionFeeBearer: CollectionFeeBearer;
  disbursementFeeBearer: DisbursementFeeBearer;
  collectionRate: string;
  disbursementRate: string;
  collectionFixedFee: string;
  collectionMinFee: string;
  collectionMaxFee: string;
  disbursementFixedFee: string;
  disbursementMinFee: string;
  disbursementMaxFee: string;
  isActive: boolean;
  notes: string;
}

export type FeeFormErrors = Partial<
  Record<
    keyof FeeForm,
    | 'errorCountry'
    | 'errorProvider'
    | 'errorCurrency'
    | 'errorBearer'
    | 'errorRate'
    | 'errorAmount'
    | 'errorMinMax'
    | 'errorDuplicate'
  >
>;

export const ENDPOINT = '/admin/payment-method-fees';

export function bpsToPercent(bps: number): string {
  return String(Number(bps) / 100);
}

function parseDecimal(raw: string): number {
  const value = raw.trim().replace(',', '.');
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(value)) return NaN;
  return Number(value);
}

function decimalPlaces(raw: string): number {
  return raw.trim().replace(',', '.').split('.')[1]?.length ?? 0;
}

export function emptyFeeForm(
  countryCode = '',
  currency = '',
  provider = ''
): FeeForm {
  return {
    id: null,
    countryCode,
    provider,
    network: 'DEFAULT',
    currency,
    collectionFeeBearer: 'PLATFORM',
    disbursementFeeBearer: 'PLATFORM',
    collectionRate: '',
    disbursementRate: '',
    collectionFixedFee: '',
    collectionMinFee: '',
    collectionMaxFee: '',
    disbursementFixedFee: '',
    disbursementMinFee: '',
    disbursementMaxFee: '',
    isActive: true,
    notes: '',
  };
}

export function feeConfigToForm(c: PaymentMethodFeeConfig): FeeForm {
  const optional = (n: number | null) => (n == null ? '' : String(n));
  return {
    id: c.id,
    countryCode: c.countryCode,
    provider: c.provider,
    network: c.network,
    currency: c.currency,
    collectionFeeBearer: c.collectionFeeBearer,
    disbursementFeeBearer: c.disbursementFeeBearer,
    collectionRate: bpsToPercent(c.collectionFeeRateBps),
    disbursementRate: bpsToPercent(c.disbursementFeeRateBps),
    collectionFixedFee: String(c.collectionFixedFee),
    collectionMinFee: optional(c.collectionMinFee),
    collectionMaxFee: optional(c.collectionMaxFee),
    disbursementFixedFee: String(c.disbursementFixedFee),
    disbursementMinFee: optional(c.disbursementMinFee),
    disbursementMaxFee: optional(c.disbursementMaxFee),
    isActive: c.isActive,
    notes: c.notes ?? '',
  };
}

export function findDuplicateFeeConfig(
  form: FeeForm,
  configs: PaymentMethodFeeConfig[]
): PaymentMethodFeeConfig | undefined {
  if (form.id) return undefined;
  return configs.find(
    (c) =>
      c.countryCode.toUpperCase() === form.countryCode.trim().toUpperCase() &&
      c.provider.toLowerCase() === form.provider.trim().toLowerCase() &&
      c.network.toUpperCase() ===
        (form.network.trim().toUpperCase() || 'DEFAULT') &&
      c.currency.toUpperCase() === form.currency.trim().toUpperCase()
  );
}

export function validateFeeForm(
  form: FeeForm,
  configs: PaymentMethodFeeConfig[] = []
): FeeFormErrors {
  const errors: FeeFormErrors = {};
  if (!/^[A-Z]{2}$/.test(form.countryCode.trim().toUpperCase()))
    errors.countryCode = 'errorCountry';
  if (!form.provider.trim()) errors.provider = 'errorProvider';
  if (!/^[A-Z]{3}$/.test(form.currency.trim().toUpperCase()))
    errors.currency = 'errorCurrency';
  if (!['PLATFORM', 'MERCHANT', 'CUSTOMER'].includes(form.collectionFeeBearer))
    errors.collectionFeeBearer = 'errorBearer';
  if (!['PLATFORM', 'MERCHANT'].includes(form.disbursementFeeBearer))
    errors.disbursementFeeBearer = 'errorBearer';

  for (const key of ['collectionRate', 'disbursementRate'] as const) {
    const n = parseDecimal(form[key]);
    if (!Number.isFinite(n) || n < 0 || n > 100 || decimalPlaces(form[key]) > 2)
      errors[key] = 'errorRate';
  }
  for (const direction of ['collection', 'disbursement'] as const) {
    const fixedKey = (direction + 'FixedFee') as
      | 'collectionFixedFee'
      | 'disbursementFixedFee';
    const minKey = (direction + 'MinFee') as
      | 'collectionMinFee'
      | 'disbursementMinFee';
    const maxKey = (direction + 'MaxFee') as
      | 'collectionMaxFee'
      | 'disbursementMaxFee';
    for (const key of [fixedKey, minKey, maxKey]) {
      if (!form[key].trim()) continue;
      const n = parseDecimal(form[key]);
      if (
        !Number.isFinite(n) ||
        n < 0 ||
        n >= 10000000000 ||
        decimalPlaces(form[key]) > 4
      )
        errors[key] = 'errorAmount';
    }
    if (
      form[minKey].trim() &&
      form[maxKey].trim() &&
      !errors[minKey] &&
      !errors[maxKey] &&
      parseDecimal(form[minKey]) > parseDecimal(form[maxKey])
    ) {
      errors[maxKey] = 'errorMinMax';
    }
  }
  if (findDuplicateFeeConfig(form, configs)) errors.provider = 'errorDuplicate';
  return errors;
}

export function feeFormToInput(form: FeeForm): PaymentMethodFeeInput {
  const optional = (raw: string) => (raw.trim() ? parseDecimal(raw) : null);
  return {
    countryCode: form.countryCode.trim().toUpperCase(),
    provider: form.provider.trim().toLowerCase(),
    network: form.network.trim().toUpperCase() || 'DEFAULT',
    currency: form.currency.trim().toUpperCase(),
    collectionFeeBearer: form.collectionFeeBearer,
    disbursementFeeBearer: form.disbursementFeeBearer,
    collectionFeeRateBps: Math.round(parseDecimal(form.collectionRate) * 100),
    disbursementFeeRateBps: Math.round(
      parseDecimal(form.disbursementRate) * 100
    ),
    collectionFixedFee: optional(form.collectionFixedFee) ?? 0,
    collectionMinFee: optional(form.collectionMinFee),
    collectionMaxFee: optional(form.collectionMaxFee),
    disbursementFixedFee: optional(form.disbursementFixedFee) ?? 0,
    disbursementMinFee: optional(form.disbursementMinFee),
    disbursementMaxFee: optional(form.disbursementMaxFee),
    isActive: form.isActive,
    notes: form.notes.trim() || null,
  };
}

export interface FeeFilters {
  countryCode: string;
  provider: string;
  status: 'all' | 'active' | 'inactive';
}

export function filterFeeConfigs(
  configs: PaymentMethodFeeConfig[],
  filters: FeeFilters
): PaymentMethodFeeConfig[] {
  return configs.filter(
    (c) =>
      (!filters.countryCode || c.countryCode === filters.countryCode) &&
      (!filters.provider || c.provider === filters.provider) &&
      (filters.status === 'all' ||
        (filters.status === 'active' ? c.isActive : !c.isActive))
  );
}

export function feeErrorMessage(err: unknown): string {
  const message = (err as { response?: { data?: { message?: unknown } } })
    ?.response?.data?.message;
  if (Array.isArray(message))
    return message.filter((m) => typeof m === 'string').join(' ');
  return typeof message === 'string' ? message : '';
}

function sortConfigs(configs: PaymentMethodFeeConfig[]) {
  return [...configs].sort((a, b) =>
    [a.countryCode, a.provider, a.network, a.currency]
      .join('|')
      .localeCompare(
        [b.countryCode, b.provider, b.network, b.currency].join('|')
      )
  );
}

// Share an in-flight list request, including during React Strict Mode remounts.
const pendingLists = new WeakMap<
  AxiosInstance,
  Promise<PaymentMethodFeeConfig[]>
>();

export function usePaymentMethodFees() {
  const apiClient = useApiClient();
  const [configs, setConfigs] = useState<PaymentMethodFeeConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState<{ message: string } | null>(null);
  const mutationLock = useRef(false);
  const requestId = useRef(0);

  const fetchConfigs = useCallback(async () => {
    const current = ++requestId.current;
    setLoading(true);
    setLoadError(null);
    try {
      let request = pendingLists.get(apiClient);
      if (!request) {
        request = apiClient
          .get<{ success: boolean; configs: PaymentMethodFeeConfig[] }>(
            ENDPOINT
          )
          .then((res) => res.data.configs ?? [])
          .finally(() => {
            pendingLists.delete(apiClient);
          });
        pendingLists.set(apiClient, request);
      }
      const data = await request;
      if (current === requestId.current) setConfigs(data);
    } catch (err) {
      if (current === requestId.current)
        setLoadError({ message: feeErrorMessage(err) });
    } finally {
      if (current === requestId.current) setLoading(false);
    }
  }, [apiClient]);

  useEffect(() => {
    void fetchConfigs();
  }, [fetchConfigs]);

  const mutate = useCallback(
    async (
      action: () => Promise<{ data: { config: PaymentMethodFeeConfig } }>
    ): Promise<PaymentMethodFeeConfig> => {
      if (mutationLock.current)
        throw new Error('A fee configuration is already being saved.');
      mutationLock.current = true;
      setSaving(true);
      try {
        const { data } = await action();
        const saved = data.config;
        setConfigs((prev) =>
          sortConfigs([...prev.filter((c) => c.id !== saved.id), saved])
        );
        return saved;
      } finally {
        mutationLock.current = false;
        setSaving(false);
      }
    },
    []
  );

  const saveConfig = useCallback(
    (form: FeeForm): Promise<PaymentMethodFeeConfig> => {
      const input = feeFormToInput(form);
      if (form.id) {
        const {
          countryCode: _countryCode,
          provider: _provider,
          network: _network,
          currency: _currency,
          ...update
        } = input;
        return mutate(() =>
          apiClient.patch<{ config: PaymentMethodFeeConfig }>(
            ENDPOINT + '/' + encodeURIComponent(form.id as string),
            update satisfies PaymentMethodFeeUpdate
          )
        );
      }
      return mutate(() =>
        apiClient.post<{ config: PaymentMethodFeeConfig }>(ENDPOINT, input)
      );
    },
    [apiClient, mutate]
  );

  const toggleActive = useCallback(
    (id: string, isActive: boolean) =>
      mutate(() =>
        apiClient.patch<{ config: PaymentMethodFeeConfig }>(
          ENDPOINT + '/' + encodeURIComponent(id) + '/active',
          { isActive }
        )
      ),
    [apiClient, mutate]
  );

  return {
    configs,
    loading,
    saving,
    loadError,
    fetchConfigs,
    saveConfig,
    toggleActive,
  };
}

import { useCallback, useState } from 'react';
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

export interface UpsertPaymentMethodFeeInput {
  countryCode: string;
  provider: string;
  network?: string;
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

export interface NetMarginPreview {
  itemCommissionBps: number;
  platformCollectionCostBps: number;
  platformDisbursementCostBps: number;
  totalPlatformPaymentCostBps: number;
  netMarginBps: number;
}

export function bpsToPercent(bps: number): string {
  const pct = (Number(bps || 0) / 100).toFixed(2);
  return pct.replace(/\.00$/, '').replace(/(\.\d)0$/, '$1');
}

export function percentToBps(percent: string | number): number {
  const n = Number(percent);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(10000, Math.round(n * 100));
}

export function computeNetMarginPreview(params: {
  itemCommissionBps: number;
  collectionFeeRateBps: number;
  collectionFeeBearer: CollectionFeeBearer;
  disbursementFeeRateBps: number;
  disbursementFeeBearer: DisbursementFeeBearer;
}): NetMarginPreview {
  const platformCollectionCostBps =
    params.collectionFeeBearer === 'PLATFORM' ? params.collectionFeeRateBps : 0;
  const platformDisbursementCostBps =
    params.disbursementFeeBearer === 'PLATFORM' ? params.disbursementFeeRateBps : 0;
  const totalPlatformPaymentCostBps =
    platformCollectionCostBps + platformDisbursementCostBps;
  return {
    itemCommissionBps: params.itemCommissionBps,
    platformCollectionCostBps,
    platformDisbursementCostBps,
    totalPlatformPaymentCostBps,
    netMarginBps: params.itemCommissionBps - totalPlatformPaymentCostBps,
  };
}

export function usePaymentMethodFees() {
  const apiClient = useApiClient();
  const [configs, setConfigs] = useState<PaymentMethodFeeConfig[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchConfigs = useCallback(
    async (countryCode?: string) => {
      setLoading(true);
      setError(null);
      try {
        const params = countryCode ? { countryCode } : undefined;
        const res = await apiClient.get<{
          success: boolean;
          configs?: PaymentMethodFeeConfig[];
        }>('/admin/payment-method-fees', { params });
        setConfigs(res.data.configs ?? []);
      } catch (err: unknown) {
        const msg =
          (err as { response?: { data?: { message?: string } }; message?: string })
            ?.response?.data?.message ||
          (err as { message?: string })?.message ||
          'Failed to load payment method fees';
        setError(msg);
      } finally {
        setLoading(false);
      }
    },
    [apiClient]
  );

  const upsertConfig = useCallback(
    async (input: UpsertPaymentMethodFeeInput): Promise<PaymentMethodFeeConfig> => {
      setSaving(true);
      setError(null);
      try {
        const res = await apiClient.post<{
          success: boolean;
          config: PaymentMethodFeeConfig;
        }>('/admin/payment-method-fees', input);
        const saved = res.data.config;
        setConfigs((prev) => {
          const idx = prev.findIndex((c) => c.id === saved.id);
          if (idx >= 0) {
            const copy = [...prev];
            copy[idx] = saved;
            return copy;
          }
          return [...prev, saved].sort((a, b) =>
            `${a.countryCode}-${a.provider}-${a.network}-${a.currency}`.localeCompare(
              `${b.countryCode}-${b.provider}-${b.network}-${b.currency}`
            )
          );
        });
        return saved;
      } catch (err: unknown) {
        const msg =
          (err as { response?: { data?: { message?: string } }; message?: string })
            ?.response?.data?.message ||
          (err as { message?: string })?.message ||
          'Failed to save payment method fee';
        setError(msg);
        throw err;
      } finally {
        setSaving(false);
      }
    },
    [apiClient]
  );

  const updateConfig = useCallback(
    async (
      id: string,
      input: Partial<UpsertPaymentMethodFeeInput>
    ): Promise<PaymentMethodFeeConfig> => {
      setSaving(true);
      setError(null);
      try {
        const res = await apiClient.patch<{
          success: boolean;
          config: PaymentMethodFeeConfig;
        }>(`/admin/payment-method-fees/${id}`, input);
        const saved = res.data.config;
        setConfigs((prev) => prev.map((c) => (c.id === saved.id ? saved : c)));
        return saved;
      } catch (err: unknown) {
        const msg =
          (err as { response?: { data?: { message?: string } }; message?: string })
            ?.response?.data?.message ||
          (err as { message?: string })?.message ||
          'Failed to update payment method fee';
        setError(msg);
        throw err;
      } finally {
        setSaving(false);
      }
    },
    [apiClient]
  );

  const toggleActive = useCallback(
    async (id: string, isActive: boolean): Promise<PaymentMethodFeeConfig> => {
      setError(null);
      try {
        const res = await apiClient.patch<{
          success: boolean;
          config: PaymentMethodFeeConfig;
        }>(`/admin/payment-method-fees/${id}/active`, { isActive });
        const saved = res.data.config;
        setConfigs((prev) => prev.map((c) => (c.id === saved.id ? saved : c)));
        return saved;
      } catch (err: unknown) {
        const msg =
          (err as { response?: { data?: { message?: string } }; message?: string })
            ?.response?.data?.message ||
          (err as { message?: string })?.message ||
          'Failed to toggle active state';
        setError(msg);
        throw err;
      }
    },
    [apiClient]
  );

  return {
    configs,
    loading,
    saving,
    error,
    fetchConfigs,
    upsertConfig,
    updateConfig,
    toggleActive,
  };
}

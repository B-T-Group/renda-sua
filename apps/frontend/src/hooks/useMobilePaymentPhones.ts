import { useCallback, useEffect, useState } from 'react';
import { useApiClient } from './useApiClient';

export type MobileMoneyVerificationMethod = 'question' | 'transaction';

export interface MobilePaymentPhone {
  id: string;
  user_id: string;
  phone_e164: string;
  is_verified: boolean;
  is_default?: boolean;
  verified_at: string | null;
  last_verification_transaction_id: string | null;
  created_at: string;
  updated_at: string;
  locationCount?: number;
  linkedToAgent?: boolean;
}

export interface MobilePaymentPhoneStatus {
  phone: MobilePaymentPhone;
  pendingTransaction?: {
    id: string;
    status: string;
    reference: string;
  } | null;
}

export function parseE164Parts(phoneE164: string): {
  countryCode: string;
  phoneNumber: string;
} {
  const digits = phoneE164.replace(/\D/g, '');
  if (digits.startsWith('237')) {
    return { countryCode: '237', phoneNumber: digits.slice(3) };
  }
  if (digits.startsWith('241')) {
    return { countryCode: '241', phoneNumber: digits.slice(3) };
  }
  if (digits.startsWith('228')) {
    return { countryCode: '228', phoneNumber: digits.slice(3) };
  }
  return { countryCode: '237', phoneNumber: digits };
}

export function useMobilePaymentPhones(autoFetch = true) {
  const apiClient = useApiClient();
  const [phones, setPhones] = useState<MobilePaymentPhone[]>([]);
  const [verificationMethod, setVerificationMethod] =
    useState<MobileMoneyVerificationMethod | null>(null);
  const [loading, setLoading] = useState(!!autoFetch);
  const [settled, setSettled] = useState(!autoFetch);
  const [error, setError] = useState<string | null>(null);

  // Same-render reset when autoFetch flips, so a late-enabled fetch cannot
  // look "settled" with the empty default list (hasVerifiedPhone === false).
  const [prevAutoFetch, setPrevAutoFetch] = useState(!!autoFetch);
  if (!!autoFetch !== prevAutoFetch) {
    setPrevAutoFetch(!!autoFetch);
    setLoading(!!autoFetch);
    setSettled(!autoFetch);
  }

  const fetchPhones = useCallback(async () => {
    if (!apiClient) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.get<{
        success: boolean;
        data: {
          phones: MobilePaymentPhone[];
          verificationMethod?: MobileMoneyVerificationMethod;
        };
      }>('/mobile-payment-phones');
      setPhones(res.data?.data?.phones ?? []);
      const method = res.data?.data?.verificationMethod;
      setVerificationMethod(
        method === 'transaction' || method === 'question' ? method : 'question'
      );
    } catch (e: any) {
      setError(e?.message || 'Failed to load mobile payment phones');
    } finally {
      setLoading(false);
      setSettled(true);
    }
  }, [apiClient]);

  useEffect(() => {
    if (autoFetch) void fetchPhones();
  }, [autoFetch, fetchPhones]);

  const createPhone = useCallback(
    async (
      countryCode: string,
      phoneNumber: string,
      options?: { setAsDefault?: boolean }
    ) => {
      if (!apiClient) throw new Error('API client not available');
      const res = await apiClient.post<{ success: boolean; data: { phone: MobilePaymentPhone } }>(
        '/mobile-payment-phones',
        {
          countryCode,
          phoneNumber,
          setAsDefault: options?.setAsDefault === true,
        }
      );
      const phone = res.data.data.phone;
      setPhones((prev) => {
        const next = prev.map((p) =>
          phone.is_default ? { ...p, is_default: false } : p
        );
        const exists = next.some((p) => p.id === phone.id);
        return exists
          ? next.map((p) => (p.id === phone.id ? phone : p))
          : [phone, ...next];
      });
      return phone;
    },
    [apiClient]
  );

  const setDefaultPhone = useCallback(
    async (id: string) => {
      if (!apiClient) throw new Error('API client not available');
      const res = await apiClient.post<{
        success: boolean;
        data: { phone: MobilePaymentPhone };
      }>(`/mobile-payment-phones/${id}/default`);
      const phone = res.data.data.phone;
      setPhones((prev) =>
        prev.map((p) =>
          p.id === phone.id
            ? phone
            : { ...p, is_default: false }
        )
      );
      return phone;
    },
    [apiClient]
  );

  const linkProfilePhone = useCallback(async () => {
    if (!apiClient) throw new Error('API client not available');
    const res = await apiClient.post<{
      success: boolean;
      data: { phone: MobilePaymentPhone | null; reason: string | null };
    }>('/mobile-payment-phones/link-profile');
    const phone = res.data.data.phone;
    if (phone) {
      setPhones((prev) => {
        const cleared = prev.map((p) => ({ ...p, is_default: false }));
        const exists = cleared.some((p) => p.id === phone.id);
        return exists
          ? cleared.map((p) => (p.id === phone.id ? phone : p))
          : [phone, ...cleared];
      });
    }
    return res.data.data;
  }, [apiClient]);

  const updatePhone = useCallback(
    async (id: string, countryCode: string, phoneNumber: string) => {
      if (!apiClient) throw new Error('API client not available');
      const res = await apiClient.patch<{ success: boolean; data: { phone: MobilePaymentPhone } }>(
        `/mobile-payment-phones/${id}`,
        { countryCode, phoneNumber }
      );
      const phone = res.data.data.phone;
      setPhones((prev) => prev.map((p) => (p.id === id ? phone : p)));
      return phone;
    },
    [apiClient]
  );

  const deletePhone = useCallback(
    async (id: string) => {
      if (!apiClient) throw new Error('API client not available');
      await apiClient.delete(`/mobile-payment-phones/${id}`);
      setPhones((prev) => prev.filter((p) => p.id !== id));
    },
    [apiClient]
  );

  const startVerification = useCallback(
    async (id: string) => {
      if (!apiClient) throw new Error('API client not available');
      const res = await apiClient.post<{
        success: boolean;
        data: { transactionId: string; message?: string };
      }>(`/mobile-payment-phones/${id}/verify`);
      return res.data.data;
    },
    [apiClient]
  );

  const confirmVerification = useCallback(
    async (id: string, businessLocationId?: string | null) => {
      if (!apiClient) throw new Error('API client not available');
      const res = await apiClient.post<{
        success: boolean;
        data: { phone: MobilePaymentPhone };
      }>(
        `/mobile-payment-phones/${id}/confirm`,
        businessLocationId ? { businessLocationId } : undefined
      );
      const phone = res.data.data.phone;
      setPhones((prev) => prev.map((p) => (p.id === id ? phone : p)));
      return phone;
    },
    [apiClient]
  );

  const getStatus = useCallback(
    async (id: string) => {
      if (!apiClient) throw new Error('API client not available');
      const res = await apiClient.get<{ success: boolean; data: MobilePaymentPhoneStatus }>(
        `/mobile-payment-phones/${id}`
      );
      const status = res.data.data;
      setPhones((prev) => prev.map((p) => (p.id === id ? status.phone : p)));
      return status;
    },
    [apiClient]
  );

  const attachAgentPhone = useCallback(
    async (mobilePaymentPhoneId: string) => {
      if (!apiClient) throw new Error('API client not available');
      await apiClient.post('/mobile-payment-phones/agent/attach', {
        mobilePaymentPhoneId,
      });
    },
    [apiClient]
  );

  const pollUntilVerified = useCallback(
    async (id: string, timeoutMs = 120000, intervalMs = 3000) => {
      const started = Date.now();
      while (Date.now() - started < timeoutMs) {
        const status = await getStatus(id);
        if (status.phone.is_verified) return status.phone;
        if (status.pendingTransaction?.status === 'failed') {
          throw new Error('Verification payment failed');
        }
        await new Promise((r) => setTimeout(r, intervalMs));
      }
      throw new Error('Verification timed out');
    },
    [getStatus]
  );

  const hasVerifiedPhone = phones.some((p) => p.is_verified);

  return {
    phones,
    verificationMethod,
    loading,
    settled,
    error,
    hasVerifiedPhone,
    fetchPhones,
    createPhone,
    setDefaultPhone,
    linkProfilePhone,
    updatePhone,
    deletePhone,
    startVerification,
    confirmVerification,
    getStatus,
    attachAgentPhone,
    pollUntilVerified,
  };
}

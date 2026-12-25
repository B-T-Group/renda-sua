import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { useApiClient } from './useApiClient';
import {
  dashboardCacheKeys,
  getDashboardCacheGeneration,
  isDashboardCacheFresh,
  readDashboardCache,
  getVerificationStatusEpoch,
  isVerificationStatusOutdated,
  settleVerificationStatusOutdated,
  shareInflight,
  subscribeVerificationStatusOutdated,
  writeDashboardCache,
} from '../utils/dashboardDataCache';

export type VerificationNextAction =
  | 'sign_agreement'
  | 'upload_id'
  | 'setup_stripe_connect'
  | 'publish_catalog'
  | 'pending_review'
  | 'verify_mobile_payment_phone'
  | 'complete';

export type MerchantContractStatus = {
  complete: boolean;
  status:
    | 'not_sent'
    | 'sent'
    | 'viewed'
    | 'signed'
    | 'declined'
    | 'expired'
    | 'cancelled'
    | 'failed'
    | null;
  version: string | null;
  acceptedAt: string | null;
  contractId: string | null;
  canDownload: boolean;
  boldSignEnabled: boolean;
};

export interface FirstPaidOrderSummary {
  id: string;
  orderNumber: string;
  amount: number;
  currency: string;
  paidAt: string;
  businessLocationId: string | null;
  locationPhone: string | null;
  mobilePaymentPhoneId: string | null;
}

export interface BusinessVerificationStatus {
  is_verified: boolean;
  businessCreatedAt?: string | null;
  firstPaidOrder?: FirstPaidOrderSummary | null;
  lifecycle_status?: 'created' | 'contract_signed' | 'active' | 'suspended';
  is_storefront_visible?: boolean;
  can_accept_orders?: boolean;
  /** True while lifecycle is not active and not suspended. */
  isOnboarding?: boolean;
  suspension?: {
    code: 'reliability_missed_orders' | 'admin' | 'unknown';
    suspendedAt: string | null;
  } | null;
  accountFullName: string;
  nextAction: VerificationNextAction;
  /** True when nextAction is a merchant setup step (agreement, payouts, or ID). */
  requiresMerchantAction?: boolean;
  paymentRail?: 'stripe' | 'mobile_money' | 'cash_only';
  hasActiveOnlineRail?: boolean;
  cashOnlyMarket?: boolean;
  contract?: MerchantContractStatus;
  steps: {
    agreement: {
      complete: boolean;
      version?: string | null;
      acceptedAt?: string | null;
      status?: string | null;
      contractId?: string | null;
    };
    identity?: {
      complete: boolean;
      status: 'missing' | 'pending' | 'approved' | 'rejected';
      uploadId?: string | null;
      rejectionReason?: string | null;
    };
    stripeConnect?: {
      complete: boolean;
      status: string;
      connected: boolean;
    };
    catalog?: {
      complete: boolean;
      hasLocation?: boolean;
      hasApprovedItem?: boolean;
      hasPendingItem?: boolean;
      hasApprovedRental?: boolean;
      hasPendingRental?: boolean;
    };
    mobilePaymentPhone?: {
      complete: boolean;
      hasVerifiedPhone: boolean;
      locationCountNeedingPhone: number;
      locationsWithItemsNeedingPhone?: number;
      totalActiveLocations?: number;
    };
  };
}

type VerificationResponse = { success: boolean; data: BusinessVerificationStatus };

/**
 * GET /business-verification/status, shared by Home, To-do, Documents and the
 * banner (cache + in-flight dedupe; fresh copy is reused on mount).
 * refresh() always goes to the network.
 */
export function useBusinessVerification(enabled = true) {
  const apiClient = useApiClient();
  const key = dashboardCacheKeys.verification;
  const [status, setStatus] = useState<BusinessVerificationStatus | null>(
    () => (enabled ? readDashboardCache<BusinessVerificationStatus>(key)?.value ?? null : null)
  );
  const [loading, setLoading] = useState(false);
  /** True once the status is known (cache) or the first request has settled. */
  const [loaded, setLoaded] = useState(() => (enabled ? !!readDashboardCache(key) : false));
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async function loadStatus(): Promise<void> {
    if (!apiClient || !enabled) return;
    const hit = readDashboardCache<BusinessVerificationStatus>(key);
    if (!hit) setLoading(true);
    setError(null);
    const gen = getDashboardCacheGeneration();
    const outdatedAtStart = isVerificationStatusOutdated();
    const epoch = getVerificationStatusEpoch();
    let superseded = false;
    try {
      const res = await shareInflight(key, () =>
        apiClient.get<VerificationResponse>('/business-verification/status')
      );
      if (gen !== getDashboardCacheGeneration()) return;
      // The contract changed while this request was in flight: drop its
      // (possibly older) answer and fetch again.
      if (getVerificationStatusEpoch() !== epoch) {
        superseded = true;
      } else if (res.data.success) {
        writeDashboardCache(key, res.data.data, gen);
        setStatus(res.data.data);
      }
    } catch (e: any) {
      setError(e?.message || 'Failed to load verification status');
    } finally {
      setLoading(false);
      setLoaded(true);
      // Success or failure: never leave the setup card skeleton stuck.
      if (!superseded) settleVerificationStatusOutdated(outdatedAtStart);
    }
    if (superseded && gen === getDashboardCacheGeneration()) {
      await loadStatus();
    }
  }, [apiClient, enabled, key]);

  useEffect(() => {
    if (!enabled) return;
    const hit = readDashboardCache<BusinessVerificationStatus>(key);
    if (hit) {
      setStatus(hit.value);
      setLoaded(true);
    }
    if (isDashboardCacheFresh(key)) return;
    void load();
  }, [enabled, key, load]);

  const outdated = useSyncExternalStore(
    subscribeVerificationStatusOutdated,
    isVerificationStatusOutdated,
    isVerificationStatusOutdated
  );

  // The status can be marked outdated while no request is in flight (e.g. the
  // dashboard mounted and reused a still-fresh cache, then the agreement page
  // marked it on unmount). Refetch once so the setup card skeleton never stays
  // up. Concurrent callers share one request.
  useEffect(() => {
    if (apiClient && enabled && outdated) {
      void load();
    }
  }, [apiClient, enabled, outdated, load]);

  return { status, loading, loaded, error, refresh: load, outdated };
}

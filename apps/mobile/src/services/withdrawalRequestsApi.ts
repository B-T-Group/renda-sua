import { api } from './apiClient';

export type WithdrawalPayoutMode = 'mobile_money' | 'stripe' | 'manual_request';
export type WithdrawalPayoutMethod = 'bank_transfer' | 'cash_pickup' | 'mobile_wallet' | 'other';
export type WithdrawalRequestStatus = 'pending' | 'approved' | 'paid' | 'rejected' | 'cancelled';

export interface WithdrawalRequestRow {
  id: string;
  account_id: string;
  amount: number | string;
  currency: string;
  payout_method: WithdrawalPayoutMethod;
  payout_details: string;
  note: string | null;
  status: WithdrawalRequestStatus;
  payment_reference: string | null;
  rejection_reason: string | null;
  created_at: string;
}

export interface WithdrawalOptions {
  mode: WithdrawalPayoutMode;
  countryCode: string | null;
  currency: string;
  availableBalance: number;
  minAmount: number;
  requirePin: boolean;
  payoutMethods: WithdrawalPayoutMethod[];
  openRequests: WithdrawalRequestRow[];
}

export const withdrawalRequestsApi = {
  options: (accountId: string) =>
    api.get<{ success: boolean; data: WithdrawalOptions }>(
      `/accounts/${accountId}/withdrawal-options`
    ),
  list: (accountId?: string) =>
    api.get<{ success: boolean; data: WithdrawalRequestRow[] }>(
      accountId ? `/withdrawal-requests?accountId=${accountId}` : '/withdrawal-requests'
    ),
  create: (body: {
    accountId: string;
    amount: number;
    payoutMethod: WithdrawalPayoutMethod;
    payoutDetails: string;
    note?: string;
    withdrawalPin?: string;
    idempotencyKey?: string;
  }) =>
    api.post<{ success: boolean; data: WithdrawalRequestRow }>('/withdrawal-requests', body),
  cancel: (id: string) =>
    api.post<{ success: boolean; data: WithdrawalRequestRow }>(
      `/withdrawal-requests/${id}/cancel`,
      {}
    ),
};

/** Pulls the API error code/message out of an apiClient error, when present. */
export function withdrawalRequestError(err: unknown): { code?: string; message?: string } {
  const e = err as {
    message?: string;
    body?: unknown;
    data?: unknown;
    response?: { data?: unknown };
  };
  const raw = e?.body ?? e?.data ?? e?.response?.data;
  let parsed: Record<string, unknown> | null = null;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      parsed = null;
    }
  } else if (raw && typeof raw === 'object') {
    parsed = raw as Record<string, unknown>;
  }
  return {
    code: typeof parsed?.error === 'string' ? parsed.error : undefined,
    message: typeof parsed?.message === 'string' ? parsed.message : e?.message,
  };
}

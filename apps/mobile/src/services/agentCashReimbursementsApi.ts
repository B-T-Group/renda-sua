import { api } from './apiClient';

export type AgentCashReimbursementStatus = 'pending' | 'approved' | 'rejected';

export interface AgentCashReimbursement {
  id: string;
  order_id: string;
  order_number?: string | null;
  amount: number;
  currency: string;
  status: AgentCashReimbursementStatus;
  rejection_reason: string | null;
  reviewed_at: string | null;
  created_at: string;
}

export const agentCashReimbursementsApi = {
  list: () =>
    api.get<{ success: boolean; data: AgentCashReimbursement[] }>('/agent/cash-reimbursements'),
  forOrder: (orderId: string) =>
    api.get<{ success: boolean; data: AgentCashReimbursement | null }>(
      `/agent/cash-reimbursements/order/${orderId}`
    ),
};

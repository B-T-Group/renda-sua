/**
 * Location-delegate order APIs (`/delegate/*`). Requires `X-Active-Delegation`.
 */

import { api } from './apiClient';
import { buildOrdersQuery } from '../utils/ordersPageQuery';
import { businessSalesPath } from '../utils/businessOrderSales';
import type {
  BusinessSalesQuery,
  BusinessSalesResponse,
} from '../types/business/orderSales';
import type {
  BusinessOrder,
  BusinessOrderFilters,
  OrdersPageParams,
  OrdersPageResponse,
  OrdersSummary,
  ConfirmOrderPayload,
  OrderActionPayload,
} from '../types/business/orders';
import type { OrderActionResponse, OrdersResponse } from '../types/agent';
import type {
  MentionableParticipant,
  OrderMessage,
  QuickMessageTemplate,
} from './agentApi';
import type { FailedDelivery } from '../types/business/failedDeliveries';

function assertActionSuccess<T extends { success?: boolean; message?: string; error?: string }>(
  res: T,
  fallback: string
): T {
  if (res.success === false) {
    throw new Error(res.message || res.error || fallback);
  }
  return res;
}

function buildFiltersQuery(filters?: BusinessOrderFilters): string {
  if (!filters || Object.keys(filters).length === 0) return '';
  const clean = Object.entries(filters).reduce(
    (acc, [key, value]) => {
      if (value !== '' && value != null) acc[key] = value;
      return acc;
    },
    {} as Record<string, unknown>
  );
  if (Object.keys(clean).length === 0) return '';
  return `?filters=${encodeURIComponent(JSON.stringify(clean))}`;
}

export const delegateApi = {
  actionsNeeded: (): Promise<{ success: boolean; pendingOrders?: unknown[] }> =>
    api.get('/delegate/actions-needed'),

  orders: {
    list: (filters?: BusinessOrderFilters): Promise<OrdersResponse> =>
      api.get<OrdersResponse>(`/delegate/orders${buildFiltersQuery(filters)}`),

    listPage: (
      filters: BusinessOrderFilters | undefined,
      page: OrdersPageParams
    ): Promise<OrdersPageResponse> =>
      api.get<OrdersPageResponse>(
        `/delegate/orders${buildOrdersQuery(filters, page)}`,
        undefined,
        { signal: page.signal }
      ),

    /** Orders of a period, their summary and sales by item, at the delegation location. */
    sales: (query: BusinessSalesQuery): Promise<BusinessSalesResponse> =>
      api.get<BusinessSalesResponse>(businessSalesPath('delegate', query)),

    summary: (): Promise<{ success: boolean; summary: OrdersSummary }> =>
      api.get('/delegate/orders/summary'),

    getById: (orderId: string): Promise<{ success: boolean; order: BusinessOrder }> =>
      api.get<{ success: boolean; order: BusinessOrder }>(`/delegate/orders/${orderId}`),

    confirm: async (body: ConfirmOrderPayload): Promise<OrderActionResponse> => {
      const res = await api.post<OrderActionResponse>('/delegate/orders/confirm', body);
      return assertActionSuccess(res, 'Failed to confirm order');
    },

    completePreparation: async (body: OrderActionPayload): Promise<OrderActionResponse> => {
      const res = await api.post<OrderActionResponse>(
        '/delegate/orders/complete_preparation',
        body
      );
      return assertActionSuccess(res, 'Failed to complete preparation');
    },

    markShipped: async (
      orderId: string,
      body?: { tracking_number?: string; carrier?: string }
    ): Promise<OrderActionResponse> => {
      const res = await api.post<OrderActionResponse>(
        `/delegate/orders/${orderId}/mark-shipped`,
        body ?? {}
      );
      return assertActionSuccess(res, 'Failed to mark order as shipped');
    },

    assignTable: async (
      orderId: string,
      tableLabel: string | null,
      tableId: string | null = null
    ): Promise<OrderActionResponse> => {
      const res = await api.post<OrderActionResponse>(
        `/delegate/orders/${orderId}/table`,
        { table_label: tableLabel, ...(tableId ? { table_id: tableId } : {}) }
      );
      return assertActionSuccess(res, 'Failed to save table');
    },

    updateTracking: async (
      orderId: string,
      body: { tracking_number: string; carrier?: string }
    ): Promise<OrderActionResponse> => {
      const res = await api.patch<OrderActionResponse>(
        `/delegate/orders/${orderId}/tracking`,
        body
      );
      return assertActionSuccess(res, 'Failed to update tracking');
    },

    cancel: async (body: OrderActionPayload): Promise<OrderActionResponse> => {
      const res = await api.post<OrderActionResponse>('/delegate/orders/cancel', body);
      return assertActionSuccess(res, 'Failed to cancel order');
    },

    getCancellationPreview: (orderId: string) =>
      api.get(`/delegate/orders/${orderId}/cancellation-preview`),

    initiatePayAtPickupPayment: async (
      orderId: string,
      body?: { phone_number?: string }
    ): Promise<{ success: boolean; message?: string }> => {
      const res = await api.post<{ success: boolean; message?: string }>(
        `/delegate/orders/${orderId}/initiate-pay-at-pickup-payment`,
        body ?? {}
      );
      return assertActionSuccess(res, 'Failed to request pickup payment');
    },

    getMessages: (orderId: string): Promise<{ success: boolean; messages: OrderMessage[]; error?: string }> =>
      api.get(`/delegate/orders/${orderId}/messages`),

    sendMessage: (
      orderId: string,
      message: string,
      mentionedUserId?: string
    ): Promise<{ success: boolean; message?: OrderMessage }> =>
      api.post(`/delegate/orders/${orderId}/messages`, { message, mentionedUserId }),

    getMentionableParticipants: (
      orderId: string
    ): Promise<{ success: boolean; participants: MentionableParticipant[] }> =>
      api.get(`/delegate/orders/${orderId}/mentionable-participants`),

    getQuickMessageTemplates: async (
      orderId: string
    ): Promise<QuickMessageTemplate[]> => {
      const res = await api.get<{
        success: boolean;
        templates: QuickMessageTemplate[];
      }>(`/delegate/orders/${orderId}/messages/quick-templates`);
      return res?.templates ?? [];
    },

    sendQuickMessage: async (orderId: string, templateId: string): Promise<void> => {
      const res = await api.post<{ success: boolean }>(
        `/delegate/orders/${orderId}/messages/quick`,
        { templateId }
      );
      if (!res?.success) throw new Error('Failed to send quick message');
    },

    markMessagesRead: (orderId: string, lastReadMessageId: string) =>
      api.post<{ success: boolean }>(`/delegate/orders/${orderId}/messages/read`, {
        lastReadMessageId,
      }),

    completeCashPickup: async (orderId: string) => {
      const res = await api.post<{ success: boolean; message?: string }>(
        `/delegate/orders/${orderId}/complete-cash-pickup`
      );
      if (!res?.success) {
        throw new Error(res?.message || 'Failed to complete Cash at Pickup order');
      }
      return res;
    },

    pickupNoshowPreview: (orderId: string) =>
      api.get(`/delegate/orders/${orderId}/pickup-noshow`),

    pickupReminder: (orderId: string) =>
      api.post(`/delegate/orders/${orderId}/pickup-reminder`),

    cancelUncollectedPickup: (
      orderId: string,
      failure_reason_id: string,
      notes?: string
    ) =>
      api.post(`/delegate/orders/${orderId}/cancel-uncollected-pickup`, {
        failure_reason_id,
        notes,
      }),

    failPickup: (orderId: string, failure_reason_id: string, notes?: string) =>
      api.post(`/delegate/orders/${orderId}/fail-pickup`, {
        failure_reason_id,
        notes,
      }),
  },

  failedDeliveries: {
    list: (
      params?: { status?: string; resolution_type?: string }
    ): Promise<{ success: boolean; failed_deliveries: FailedDelivery[] }> => {
      const q = new URLSearchParams();
      if (params?.status) q.set('status', params.status);
      if (params?.resolution_type) q.set('resolution_type', params.resolution_type);
      const qs = q.toString();
      return api.get(`/delegate/failed-deliveries${qs ? `?${qs}` : ''}`);
    },
    get: (
      orderId: string
    ): Promise<{ success: boolean; failed_delivery: FailedDelivery }> =>
      api.get(`/delegate/failed-deliveries/${orderId}`),
    resolve: (
      orderId: string,
      body: unknown
    ): Promise<{ success: boolean; message?: string }> =>
      api.post(`/delegate/failed-deliveries/${orderId}/resolve`, body),
  },

  failedPickups: {
    list: (status?: 'pending' | 'completed') => {
      const q = status ? `?status=${status}` : '';
      return api.get(`/delegate/failed-pickups${q}`);
    },
  },
};

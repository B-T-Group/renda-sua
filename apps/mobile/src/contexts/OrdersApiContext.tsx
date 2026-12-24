import React, { createContext, useContext, useMemo } from 'react';
import { businessApi } from '../services/businessApi';
import { delegateApi } from '../services/delegateApi';
import { agentApi } from '../services/agentApi';
import type {
  BusinessOrder,
  BusinessOrderFilters,
  ConfirmOrderPayload,
  OrderActionPayload,
  OrdersPageParams,
  OrdersPageResponse,
  OrdersSummary,
  ReconcileCashPayload,
} from '../types/business/orders';
import type { OrderActionResponse, OrdersResponse } from '../types/agent';
import type { BusinessSalesQuery, BusinessSalesResponse } from '../types/business/orderSales';
import type {
  MentionableParticipant,
  OrderMessage,
  QuickMessageTemplate,
} from '../services/agentApi';

export type OrdersApiMode = 'owner' | 'delegate';

export type OrdersApi = {
  mode: OrdersApiMode;
  list: (filters?: BusinessOrderFilters) => Promise<OrdersResponse>;
  /** One keyset page of orders (closed-order sections, server search). */
  listPage: (
    filters: BusinessOrderFilters | undefined,
    page: OrdersPageParams
  ) => Promise<OrdersPageResponse>;
  /** Orders of a period + summary + sales by item (owner or delegate endpoint by mode). */
  sales: (query: BusinessSalesQuery) => Promise<BusinessSalesResponse>;
  /** Active / completed / cancelled / failed counts for this scope. */
  summary: (filters?: BusinessOrderFilters) => Promise<OrdersSummary>;
  getById: (orderId: string) => Promise<{ success: boolean; order: BusinessOrder }>;
  confirm: (body: ConfirmOrderPayload) => Promise<OrderActionResponse>;
  cancel: (body: OrderActionPayload) => Promise<OrderActionResponse>;
  completePreparation: (body: OrderActionPayload) => Promise<OrderActionResponse>;
  markShipped: (
    orderId: string,
    body?: { tracking_number?: string; carrier?: string }
  ) => Promise<OrderActionResponse>;
  updateTracking: (
    orderId: string,
    body: { tracking_number: string; carrier?: string }
  ) => Promise<OrderActionResponse>;
  complete?: (body: OrderActionPayload) => Promise<OrderActionResponse>;
  completeCashPickup: (orderId: string) => Promise<unknown>;
  /** Eat-in only: assign, change or clear (null) the table. */
  assignTable: (
    orderId: string,
    tableLabel: string | null,
    tableId?: string | null
  ) => Promise<OrderActionResponse>;
  initiatePayAtPickupPayment: (
    orderId: string,
    body?: { phone_number?: string }
  ) => Promise<{ success: boolean; message?: string }>;
  generateDeliveryOverwriteCode?: (
    orderId: string
  ) => Promise<{ success: boolean; overwriteCode?: string; message?: string }>;
  reconcileCashException?: (
    orderId: string,
    body: ReconcileCashPayload
  ) => Promise<{ success: boolean; message?: string }>;
  getMessages: (
    orderId: string
  ) => Promise<{ success: boolean; messages: OrderMessage[]; error?: string }>;
  sendMessage: (
    orderId: string,
    message: string,
    mentionedUserId?: string
  ) => Promise<{ success: boolean; message?: OrderMessage }>;
  getMentionableParticipants: (
    orderId: string
  ) => Promise<{ success: boolean; participants: MentionableParticipant[] }>;
  getQuickMessageTemplates: (orderId: string) => Promise<QuickMessageTemplate[]>;
  sendQuickMessage: (orderId: string, templateId: string) => Promise<void>;
  markMessagesRead: (
    orderId: string,
    lastReadMessageId: string
  ) => Promise<{ success: boolean }>;
  pickupNoshowPreview: (orderId: string) => Promise<unknown>;
  pickupReminder: (orderId: string) => Promise<unknown>;
  cancelUncollectedPickup: (
    orderId: string,
    failureReasonId: string,
    notes?: string
  ) => Promise<unknown>;
  failPickup: (
    orderId: string,
    failureReasonId: string,
    notes?: string
  ) => Promise<unknown>;
};

function buildOwnerOrdersApi(): OrdersApi {
  return {
    mode: 'owner',
    list: (f) => businessApi.orders.list(f),
    listPage: (f, page) => businessApi.orders.listPage(f, page),
    sales: (q) => businessApi.orders.sales(q),
    summary: async (f) => (await businessApi.orders.summary(f)).summary,
    getById: (id) => businessApi.orders.getById(id),
    confirm: (b) => businessApi.orders.confirm(b),
    cancel: (b) => businessApi.orders.cancel(b),
    completePreparation: (b) => businessApi.orders.completePreparation(b),
    markShipped: (id, body) => businessApi.orders.markShipped(id, body),
    updateTracking: (id, body) => businessApi.orders.updateTracking(id, body),
    assignTable: (id, table, tableId) => businessApi.orders.assignTable(id, table, tableId),
    complete: (b) => businessApi.orders.complete(b),
    completeCashPickup: (id) => businessApi.orders.completeCashPickup(id),
    initiatePayAtPickupPayment: (id, body) =>
      businessApi.orders.initiatePayAtPickupPayment(id, body),
    generateDeliveryOverwriteCode: (id) =>
      businessApi.orders.generateDeliveryOverwriteCode(id),
    reconcileCashException: (id, body) =>
      businessApi.orders.reconcileCashException(id, body),
    getMessages: (id) => agentApi.orders.getMessages(id),
    sendMessage: (id, message, mentionedUserId) =>
      agentApi.orders.sendMessage(id, message, mentionedUserId),
    getMentionableParticipants: (id) =>
      agentApi.orders.getMentionableParticipants(id),
    getQuickMessageTemplates: (id) => agentApi.orders.getQuickMessageTemplates(id),
    sendQuickMessage: (id, templateId) =>
      agentApi.orders.sendQuickMessage(id, templateId),
    markMessagesRead: (id, lastReadMessageId) =>
      agentApi.orders.markMessagesRead(id, lastReadMessageId),
    pickupNoshowPreview: (id) => businessApi.pickupNoshow.preview(id),
    pickupReminder: (id) => businessApi.pickupNoshow.remind(id),
    cancelUncollectedPickup: (id, reasonId, notes) =>
      businessApi.pickupNoshow.cancel(id, reasonId, notes),
    failPickup: (id, reasonId, notes) =>
      businessApi.failedPickups.fail(id, reasonId, notes),
  };
}

function buildDelegateOrdersApi(): OrdersApi {
  return {
    mode: 'delegate',
    list: (f) => delegateApi.orders.list(f),
    listPage: (f, page) => delegateApi.orders.listPage(f, page),
    sales: (q) => delegateApi.orders.sales(q),
    summary: async () => (await delegateApi.orders.summary()).summary,
    getById: (id) => delegateApi.orders.getById(id),
    confirm: (b) => delegateApi.orders.confirm(b),
    cancel: (b) => delegateApi.orders.cancel(b),
    completePreparation: (b) => delegateApi.orders.completePreparation(b),
    markShipped: (id, body) => delegateApi.orders.markShipped(id, body),
    updateTracking: (id, body) => delegateApi.orders.updateTracking(id, body),
    assignTable: (id, table, tableId) => delegateApi.orders.assignTable(id, table, tableId),
    completeCashPickup: (id) => delegateApi.orders.completeCashPickup(id),
    initiatePayAtPickupPayment: (id, body) =>
      delegateApi.orders.initiatePayAtPickupPayment(id, body),
    getMessages: (id) => delegateApi.orders.getMessages(id),
    sendMessage: (id, message, mentionedUserId) =>
      delegateApi.orders.sendMessage(id, message, mentionedUserId),
    getMentionableParticipants: (id) =>
      delegateApi.orders.getMentionableParticipants(id),
    getQuickMessageTemplates: (id) =>
      delegateApi.orders.getQuickMessageTemplates(id),
    sendQuickMessage: (id, templateId) =>
      delegateApi.orders.sendQuickMessage(id, templateId),
    markMessagesRead: (id, lastReadMessageId) =>
      delegateApi.orders.markMessagesRead(id, lastReadMessageId),
    pickupNoshowPreview: (id) => delegateApi.orders.pickupNoshowPreview(id),
    pickupReminder: (id) => delegateApi.orders.pickupReminder(id),
    cancelUncollectedPickup: (id, reasonId, notes) =>
      delegateApi.orders.cancelUncollectedPickup(id, reasonId, notes),
    failPickup: (id, reasonId, notes) =>
      delegateApi.orders.failPickup(id, reasonId, notes),
  };
}

const ownerDefault = buildOwnerOrdersApi();

const OrdersApiContext = createContext<OrdersApi>(ownerDefault);

export function OwnerOrdersApiProvider({ children }: { children: React.ReactNode }) {
  const value = useMemo(() => buildOwnerOrdersApi(), []);
  return <OrdersApiContext.Provider value={value}>{children}</OrdersApiContext.Provider>;
}

export function DelegateOrdersApiProvider({ children }: { children: React.ReactNode }) {
  const value = useMemo(() => buildDelegateOrdersApi(), []);
  return <OrdersApiContext.Provider value={value}>{children}</OrdersApiContext.Provider>;
}

export function useOrdersApi(): OrdersApi {
  return useContext(OrdersApiContext);
}

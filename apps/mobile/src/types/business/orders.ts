import type { Order } from '../agent';

export type BusinessOrder = Order & {
  reconciliation_status?: 'none' | 'pending_manual_reconciliation' | 'reconciled';
  payment_status?: string;
  is_cooked_food_pickup?: boolean | null;
  pay_after_merchant_confirm?: boolean | null;
  pay_after_agent_assigned?: boolean | null;
  payment_requested_at?: string | null;
  /** Orders placed before net pricing: what the business was paid for the items (the payout). */
  business_items_amount?: number | null;
  /** Stripe Tax breakdown stored on the order ({ taxes: [{ tax_type, percentage, amount_minor }] }). */
  tax_breakdown?: unknown;
};

/** Hasura-style status filter (string equality or operator object). */
export type BusinessOrderStatusFilter =
  | string
  | { _eq?: string; _in?: string[]; _nin?: string[] };

/** Counts from GET /orders/summary (and /delegate/orders/summary). */
export interface OrdersSummary {
  active: number;
  completed: number;
  cancelled: number;
  failed: number;
}

export interface OrdersPageCursor {
  created_at: string;
  id: string;
}

export interface OrdersPageParams {
  pageSize?: number;
  cursor?: OrdersPageCursor | null;
  signal?: AbortSignal;
}

/** One keyset page from GET /orders?page_size=… (newest first). */
export interface OrdersPageResponse {
  success: boolean;
  orders: BusinessOrder[];
  has_more: boolean;
  next_cursor: OrdersPageCursor | null;
}

export interface BusinessOrderFilters {
  search?: string;
  status?: string;
  current_status?: BusinessOrderStatusFilter;
  reconciliation_status?: string;
  /** Only orders placed at this business location. */
  business_location_id?: string;
  dateFrom?: string;
  dateTo?: string;
}

export interface ConfirmOrderPayload {
  orderId: string;
  notes?: string;
  ready_in_minutes?: number;
  eat_in_unavailable?: boolean;
  /** Eat-in only: table given with confirm (optional, max 40 chars). */
  table_label?: string;
  /** Eat-in only: one of the location tables; wins over table_label. */
  table_id?: string;
  delivery_time_window_id?: string;
  delivery_window_details?: {
    slot_id: string;
    preferred_date: string;
    special_instructions?: string;
  };
}

export interface OrderActionPayload {
  orderId: string;
  notes?: string;
  cancellationReasonId?: number;
}

export interface ReconcileCashPayload {
  customerPhone: string;
  reference?: string;
  notes?: string;
}

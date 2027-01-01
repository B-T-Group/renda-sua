/**
 * Types partagés pour les écrans et services agent (alignés backend / web).
 */

export interface OrderItem {
  id: string;
  quantity: number;
  special_instructions?: string;
  item_name?: string;
  is_cooked_food?: boolean | null;
  variant_name?: string | null;
  variant_snapshot?: { image_url?: string | null } | null;
  unit_price?: number;
  /** Net pricing: the business's own price per unit. */
  merchant_unit_price?: number | null;
  total_price?: number;
  item?: {
    is_cooked_food?: boolean | null;
    name?: string;
    weight?: number;
    weight_unit?: string;
    dimensions?: string;
    is_fragile?: boolean;
    is_perishable?: boolean;
    item_sub_category?: { name: string; item_category?: { name: string } };
    item_images?: Array<{
      image_url?: string;
      image_type?: string | null;
      display_order?: number | null;
      /** Server-resolved display URL: thumbnail when ready, else image_url. */
      display_url?: string | null;
    }>;
  };
}

export interface Address {
  id: string;
  address_line_1: string;
  address_line_2?: string | null;
  city: string;
  state: string;
  postal_code?: string | null;
  country: string;
  latitude?: number | string | null;
  longitude?: number | string | null;
  instructions?: string | null;
}

export interface Client {
  id: string;
  user: { id: string; first_name: string; last_name: string; email?: string; phone_number?: string };
}

export interface Business {
  id: string;
  name: string;
  user: { id: string; first_name: string; last_name: string; email?: string; phone_number?: string };
}

export interface BusinessLocation {
  id: string;
  name: string;
  location_type: string;
  mobile_payment_phone?: { is_verified?: boolean } | null;
  address: Address;
}

export interface BuyerReliabilitySummary {
  completed_orders_count: number;
  noshow_strikes_90d: number;
  is_new_buyer: boolean;
}

export interface CashPickupStrikeSummary {
  id?: string;
  status?: string | null;
  created_at?: string | null;
  disputed_at?: string | null;
}

export interface Order {
  id: string;
  order_number: string;
  client_id: string;
  business_id: string;
  business_location_id: string;
  assigned_agent_id?: string;
  /** #664: 'dedicated_auto' | 'dedicated_offer' | … (agent GET order). */
  assignment_source?: string | null;
  /** #664: end of the "Can't take this" window for a dedicated auto-assignment (ISO). */
  dedicated_release_until?: string | null;
  delivery_address_id: string;
  subtotal?: number;
  base_delivery_fee?: number;
  per_km_delivery_fee?: number;
  tax_amount: number;
  service_fee?: number;
  /** Net pricing (pricing_version 2) amounts and receipt data. */
  pricing_version?: number | null;
  commission_pricing_mode?: 'added_to_price' | 'included_in_price' | null;
  commission_amount?: number | null;
  item_tax_amount?: number | null;
  commission_tax_amount?: number | null;
  service_fee_tax_amount?: number | null;
  client_charged_total?: number | null;
  business_net_total?: number | null;
  merchant_items_subtotal?: number | null;
  items_tax_exempt?: boolean | null;
  stripe_receipt_url?: string | null;
  tax_jurisdiction?: string | null;
  total_amount?: number;
  currency: string;
  current_status: string;
  deposit_amount?: number | null;
  deposit_paid?: number | null;
  amount_due?: number | null;
  /** Deposit payment status (backend enum: none|pending|paid|failed|forfeited|refunded; pending_payment is current_status). #275 merged @ 3ed60fab. */
  /** Deposit refund state: none | pending | refunded | failed. */
  deposit_refund_status?: 'none' | 'pending' | 'refunded' | 'failed' | null;
  deposit_status?: 'none' | 'pending' | 'paid' | 'failed' | 'forfeited' | 'refunded' | null;
  /** Database transaction ID for MoMo deposit collect (FK to mobile_payment_transactions). #275 merged @ 3ed60fab. */
  deposit_mobile_payment_transaction_id?: string | null;
  acceptance_state?: string | null;
  acceptance_deadline_at?: string | null;
  acceptance_activates_at?: string | null;
  grace_deadline_at?: string | null;
  busy_extra_prep_minutes?: number | null;
  estimated_prep_minutes?: number | null;
  is_cooked_food_pickup?: boolean | null;
  eat_in?: boolean | null;
  eat_in_unavailable?: boolean | null;
  /** Table the kitchen gave an eat-in order (free text). */
  table_label?: string | null;
  table_id?: string | null;
  /** Eat-in: when the customer tapped "I'm here" (null until then, or after Undo). */
  client_arrived_at?: string | null;
  pay_after_merchant_confirm?: boolean | null;
  pay_after_agent_assigned?: boolean | null;
  payment_requested_at?: string | null;
  /** Buyer-only: Mobile Money number saved on this unpaid deferred-payment order. */
  client_payment_phone?: string | null;
  /** Buyer-only: the client can start a doorstep Mobile Money payment. */
  client_doorstep_mobile_money_available?: boolean | null;
  cash_delivery_pending_mobile_payment?: {
    initiated_by: 'client' | 'agent';
    status: string;
    created_at?: string | null;
  } | null;
  client_ready_nudge_sent_at?: string | null;
  estimated_delivery_time?: string;
  actual_delivery_time?: string;
  special_instructions?: string;
  preferred_delivery_time?: string;
  requires_fast_delivery: boolean;
  /** Aligné web / Hasura `users.orders` (agent GET order). */
  payment_method?: string | null;
  payment_timing?: 'pay_now' | 'pay_at_delivery' | 'pay_at_pickup' | string | null;
  payment_source?: 'wallet' | 'mobile_payment' | 'credit_card' | 'cash' | string | null;
  cash_collected_at?: string | null;
  cash_collected_by_user_id?: string | null;
  buyer_reliability?: BuyerReliabilitySummary | null;
  cash_pickup_strike?: CashPickupStrikeSummary | null;
  payment_status?: string;
  verified_agent_delivery?: boolean;
  shipping_tracking_number?: string | null;
  shipping_carrier?: string | null;
  shipped_at?: string | null;
  received_at?: string | null;
  created_at: string;
  updated_at: string;
  delivery_commission?: number;
  agent_hold_amount?: number;
  /** Approximate km from agent GPS to pickup (open orders). */
  pickup_distance_km?: number | null;
  /** Pickup location is one of this agent's dedicated stores. */
  my_dedicated_store?: boolean;
  client: Client;
  business: Business;
  business_location: BusinessLocation;
  delivery_address: Address;
  is_diaspora_order?: boolean | null;
  is_third_party_recipient?: boolean | null;
  recipient_name?: string | null;
  recipient_phone?: string | null;
  recipient_email?: string | null;
  delivery_contact?: {
    name: string;
    phone: string | null;
    is_recipient: boolean;
  } | null;
  order_items: OrderItem[];
  fulfillment_method?: string | null;
  fulfillment_timing?: 'asap' | 'scheduled' | null;
  promised_ready_at?: string | null;
  promised_fulfill_by?: string | null;
  dispatch_ready_at?: string | null;
  pickup_by?: string | null;
  assigned_at?: string | null;
  pickup_due_at?: string | null;
  pickup_state?: string | null;
  pickup_extension_minutes?: number | null;
  pickup_paused_at?: string | null;
  reassignment_count?: number | null;
  dispatch_round?: number | null;
  dispatch_exhausted_at?: string | null;
  completed_at?: string | null;
  /** When the delivery went past its promised time (ISO); set by the overdue cron, null otherwise. */
  delivery_overdue_at?: string | null;
  assigned_agent?: {
    id: string;
    user_id: string;
    user: { first_name?: string; last_name?: string; email?: string; phone_number?: string };
  };
  agent_arrived_pickup_at?: string | null;
  /** Server-filtered details of the current agent during an active delivery. */
  agent_card?: import('../utils/assignedAgentCard').OrderAgentCard | null;
  order_status_history?: Array<{
    id: string;
    status: string;
    previous_status?: string;
    notes?: string;
    created_at: string;
    /** 'client' | 'business' | 'agent' | 'system'. The only actor detail a buyer receives. */
    changed_by_type?: string | null;
    changed_by_user?: { first_name?: string; last_name?: string };
  }>;
  delivery_time_window_id?: string | null;
  delivery_time_windows?: Array<{
    id: string;
    preferred_date?: string;
    time_slot_start?: string;
    time_slot_end?: string;
    special_instructions?: string;
    is_confirmed?: boolean | null;
    slot?: { slot_name?: string };
  }>;
}

export interface OpenOrdersResponse {
  success: boolean;
  orders: Order[];
  canClaim?: boolean;
  previewMode?: 'country' | 'region';
  message?: string;
}

export interface OrdersResponse {
  success: boolean;
  orders: Order[];
  message?: string;
}

export interface OrderActionResponse {
  success: boolean;
  reimbursement?: { amount: number; currency: string; status?: 'pending' | 'approved' | 'rejected' | null; rejection_reason?: string | null };
  order?: Order;
  message: string;
  pay_after_merchant_confirm?: boolean;
  pay_after_agent_assigned?: boolean;
  ready_in_minutes?: number;
}

/** POST / DELETE /orders/:id/arrived. `changed` is false when nothing needed to change. */
export interface OrderArrivedResponse {
  success: boolean;
  order_id: string;
  client_arrived_at: string | null;
  changed: boolean;
}

export interface ClaimOrderTopupResponse extends OrderActionResponse {
  holdAmount?: number;
  phoneNumber?: string;
  paymentTransaction?: {
    id?: string;
    transactionId?: string;
    success?: boolean;
  };
}

export interface OrderCancelResponse {
  success: boolean;
  order?: Order;
  message?: string;
}

export interface CancellationReason {
  id: number;
  value: string;
  display: string;
}

export type RefundType =
  | 'full'
  | 'partial'
  | 'none'
  | 'wallet_credit'
  | 'authorization_release';

export interface CancellationPreview {
  canCancel: boolean;
  reasonIfBlocked?: string;
  refundType: RefundType;
  refundAmount: number;
  refundCurrency: string;
  cancellationFee: number;
  cancellationFeePercent?: number;
  merchantShare?: number;
  platformShare?: number;
  estimatedRefundProcessingTime: string;
  paymentSource: string;
  cancellationConsequences: string[];
  availableCancellationReasons: CancellationReason[];
}

export interface RecentCommission {
  orderId: string;
  orderNumber: string;
  amount: number;
  deliveredAt: string | null;
}

export interface AgentEarningsSummary {
  todayEarnings: number;
  currency: string;
  todayDeliveryCount: number;
  activeOrderCount: number;
  recentCommissions: RecentCommission[];
}

export interface AgentEarningsSummaryResponse {
  success: boolean;
  todayEarnings: number;
  currency: string;
  todayDeliveryCount: number;
  activeOrderCount: number;
  recentCommissions: RecentCommission[];
}

export interface AgentEarnings {
  totalEarnings: number;
  baseDeliveryCommission: number;
  perKmDeliveryCommission: number;
  currency: string;
}

export interface FailedDeliveryReason {
  id: string;
  reason?: string;
  reason_fr?: string;
  reason_en?: string;
  reason_key?: string;
  is_active: boolean;
  sort_order?: number;
}

export interface UserAddress {
  id: string;
  address_line_1: string;
  address_line_2?: string | null;
  city: string;
  state: string;
  postal_code?: string | null;
  country: string;
  is_primary?: boolean;
  address_type?: string;
}

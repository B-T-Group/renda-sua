import { useCallback, useState } from 'react';
import {
  useOrdersApiPrefix,
  withOrdersApiPrefix,
} from '../contexts/OrdersApiPrefixContext';
import { useApiClient } from './useApiClient';

export interface OrderData {
  agent_arrived_pickup_at?: string | null;
  /** Server-filtered details of the current agent during an active delivery. */
  agent_card?: import('../utils/assignedAgentCard').OrderAgentCard | null;
  id: string;
  order_number: string;
  client_id: string;
  business_id: string;
  business_location_id: string;
  assigned_agent_id?: string;
  delivery_address_id?: string | null;
  fulfillment_method?: 'delivery' | 'pickup' | 'shipping';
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
  /** When the delivery went past its promised time (ISO); set by the overdue cron, null otherwise. */
  delivery_overdue_at?: string | null;
  pickup_pause_reason?: string | null;
  reassignment_count?: number | null;
  dispatch_round?: number | null;
  dispatch_exhausted_at?: string | null;
  subtotal?: number; // Optional for agents
  base_delivery_fee?: number; // Optional for agents
  per_km_delivery_fee?: number; // Optional for agents
  tax_amount: number;
  service_fee?: number;
  pricing_version?: number | null;
  commission_pricing_mode?: 'added_to_price' | 'included_in_price' | null;
  commission_amount?: number | null;
  commission_rate_bps?: number | null;
  item_tax_amount?: number | null;
  commission_tax_amount?: number | null;
  service_fee_tax_amount?: number | null;
  client_charged_total?: number | null;
  business_net_total?: number | null;
  items_tax_exempt?: boolean | null;
  merchant_items_subtotal?: number | null;
  stripe_receipt_url?: string | null;
  tax_jurisdiction?: string | null;
  total_amount?: number; // Optional for agents
  currency: string;
  client_ready_nudge_sent_at?: string | null;
  current_status: string;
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
  estimated_delivery_time?: string;
  actual_delivery_time?: string;
  special_instructions?: string;
  preferred_delivery_time?: string;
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
  requires_fast_delivery: boolean;
  payment_method?: string;
  payment_status: string;
  payment_source?: 'wallet' | 'mobile_payment' | 'credit_card' | 'cash';
  cash_collected_at?: string | null;
  cash_collected_by_user_id?: string | null;
  buyer_reliability?: {
    completed_orders_count: number;
    noshow_strikes_90d: number;
    is_new_buyer: boolean;
  } | null;
  payment_timing?: 'pay_now' | 'pay_at_delivery' | 'pay_at_pickup';
  reconciliation_status?: 'none' | 'pending_manual_reconciliation' | 'reconciled';
  deposit_amount?: number | null;
  deposit_status?:
    | 'none'
    | 'pending'
    | 'paid'
    | 'failed'
    | 'forfeited'
    | 'refunded'
    | null;
  amount_due?: number | null;
  verified_agent_delivery: boolean;
  created_at: string;
  updated_at: string;
  completed_at?: string | null;
  access_reason: string;
  delivery_commission?: number; // Computed field for agents
  agent_hold_amount?: number; // Amount required by agent to claim this order
  client: {
    id: string;
    user_id: string;
    user: {
      id: string;
      identifier: string;
      first_name: string;
      last_name: string;
      email: string;
      phone_number?: string;
    };
  };
  business: {
    id: string;
    user_id: string;
    name: string;
    is_admin: boolean;
    user: {
      id: string;
      identifier: string;
      first_name: string;
      last_name: string;
      email: string;
      phone_number?: string;
    };
  };
  business_location: {
    id: string;
    name: string;
    location_type: string;
    mobile_payment_phone?: { is_verified?: boolean } | null;
    address: {
      id: string;
      address_line_1: string;
      address_line_2?: string;
      city: string;
      state: string;
      postal_code: string;
      country: string;
      latitude?: number;
      longitude?: number;
      instructions?: string;
    };
  };
  delivery_address?: {
    id: string;
    address_line_1: string;
    address_line_2?: string;
    city: string;
    state: string;
    postal_code: string;
    country: string;
    latitude?: number;
    longitude?: number;
    instructions?: string;
  } | null;
  assigned_agent?: {
    id: string;
    user_id: string;
    is_verified: boolean;
    is_internal?: boolean;
    user: {
      id: string;
      identifier: string;
      first_name: string;
      last_name: string;
      email: string;
      phone_number?: string;
      profile_picture_url?: string;
    };
  };
  order_items: Array<{
    id: string;
    business_inventory_id?: string;
    item_id?: string;
    item_name?: string;
    item_description?: string;
    item_variant_id?: string | null;
    variant_name?: string | null;
    merchant_unit_price?: number | null;
    variant_snapshot?: {
      price?: number | null;
      weight?: number | null;
      weight_unit?: string | null;
      dimensions?: string | null;
      color?: string | null;
      image_url?: string | null;
    } | null;
    unit_price?: number; // Optional for agents
    quantity: number;
    total_price?: number; // Optional for agents
    special_instructions?: string;
    item: {
      id?: string;
      is_cooked_food?: boolean | null;
      sku?: string;
      name?: string;
      description?: string;
      currency?: string;
      model?: string;
      color?: string;
      weight?: number;
      weight_unit?: string;
      dimensions?: string;
      is_fragile?: boolean;
      is_perishable?: boolean;
      brand?: {
        id: string;
        name: string;
        description?: string;
      };
      item_sub_category: {
        id?: string;
        name: string;
        description?: string;
        item_category: {
          id?: string;
          name: string;
          description?: string;
        };
      };
      item_images?: Array<{
        id: string;
        image_url: string;
        alt_text?: string;
        display_order: number;
      }>;
    };
  }>;
  order_status_history: Array<{
    id: string;
    order_id: string;
    status: string;
    previous_status?: string;
    notes?: string;
    changed_by_type: string;
    changed_by_user_id: string;
    created_at: string;
    changed_by_user: {
      id: string;
      identifier: string;
      first_name: string;
      last_name: string;
      email: string;
      agent?: {
        id: string;
        user: {
          first_name: string;
          last_name: string;
          email: string;
        };
      };
      business?: {
        id: string;
        name: string;
        user: {
          first_name: string;
          last_name: string;
          email: string;
        };
      };
      client?: {
        id: string;
        user: {
          first_name: string;
          last_name: string;
          email: string;
        };
      };
    };
  }>;
  order_holds?: Array<{
    id: string;
    client_id: string;
    agent_id?: string;
    client_hold_amount: number;
    agent_hold_amount: number;
    delivery_fees: number;
    currency: string;
    status: string;
    created_at: string;
    updated_at: string;
  }>; // Optional for agents
  delivery_time_windows: Array<{
    id: string;
    order_id: string;
    slot_id: string;
    preferred_date: string;
    time_slot_start: string;
    time_slot_end: string;
    is_confirmed?: boolean;
    special_instructions?: string;
    confirmed_at?: string;
    confirmed_by?: string;
    created_at?: string;
    updated_at?: string;
    slot: {
      id: string;
      slot_name?: string;
      slot_type?: string;
      start_time?: string;
      end_time?: string;
      is_active?: boolean;
    };
    confirmedByUser?: {
      id: string;
      first_name: string;
      last_name: string;
      email: string;
    };
  }>;
}

interface UseOrderByIdResult {
  order: OrderData | null;
  loading: boolean;
  error: string | null;
  fetchOrder: (orderId: string) => Promise<void>;
  refetch: () => Promise<void>;
  /** Optimistic local change (e.g. "I'm here"). */
  patchOrder: (patch: Partial<OrderData>) => void;
}

export const useOrderById = (): UseOrderByIdResult => {
  const [order, setOrder] = useState<OrderData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastOrderId, setLastOrderId] = useState<string | null>(null);
  const apiClient = useApiClient();
  const ordersPrefix = useOrdersApiPrefix();

  const fetchOrder = useCallback(
    async (orderId: string) => {
      setLoading(true);
      setError(null);
      setLastOrderId(orderId);

      try {
        const response = await apiClient.get(
          withOrdersApiPrefix(ordersPrefix, `/orders/${orderId}`)
        );
        if (response.data.success) {
          setOrder(response.data.order);
        } else {
          setError(response.data.error || 'Failed to fetch order');
        }
      } catch (err: any) {
        console.error('Error fetching order:', err);
        setError(
          err.response?.data?.error ||
            err.message ||
            'An error occurred while fetching the order'
        );
      } finally {
        setLoading(false);
      }
    },
    [apiClient, ordersPrefix]
  );

  const refetch = useCallback(async () => {
    if (lastOrderId) {
      await fetchOrder(lastOrderId);
    }
  }, [fetchOrder, lastOrderId]);

  const patchOrder = useCallback((patch: Partial<OrderData>) => {
    setOrder((prev) => (prev ? { ...prev, ...patch } : prev));
  }, []);

  return {
    order,
    loading,
    error,
    fetchOrder,
    refetch,
    patchOrder,
  };
};

import { useCallback, useEffect, useState } from 'react';
import { useApiClient } from './useApiClient';

export interface OrderItem {
  id: string;
  item_name: string;
  item_description: string;
  unit_price: number;
  quantity: number;
  total_price: number;
  special_instructions: string;
  item: {
    sku: string;
    currency: string;
    model: string;
    color: string;
    weight?: number;
    weight_unit?: string;
    dimensions?: string;
    brand: {
      id: string;
      name: string;
    };
    item_sub_category: {
      id: string;
      name: string;
      item_category: {
        id: string;
        name: string;
      };
    };
    item_images: {
      id: string;
      image_url: string;
    }[];
  };
}

export interface OrderStatusHistory {
  id: string;
  status: string;
  previous_status: string;
  notes: string;
  changed_by_type: string;
  changed_by_user_id: string;
  created_at: string;
  changed_by_user: {
    agent?: {
      user: {
        email: string;
        first_name: string;
        last_name: string;
      };
    };
    business?: {
      user: {
        email: string;
        first_name: string;
        last_name: string;
      };
    };
    client?: {
      user: {
        first_name: string;
        email: string;
        last_name: string;
      };
    };
  };
}

export interface Order {
  id: string;
  order_number: string;
  client_id: string;
  business_id: string;
  business_location_id: string;
  assigned_agent_id?: string;
  delivery_address_id: string;
  subtotal: number;
  base_delivery_fee: number;
  per_km_delivery_fee: number;
  tax_amount: number;
  service_fee?: number;
  total_amount: number;
  currency: string;
  current_status: string;
  acceptance_state?: string | null;
  acceptance_deadline_at?: string | null;
  acceptance_activates_at?: string | null;
  estimated_delivery_time?: string;
  actual_delivery_time?: string;
  special_instructions?: string;
  preferred_delivery_time?: string;
  requires_fast_delivery: boolean;
  payment_status?: string;
  client_arrived_at?: string | null;
  table_label?: string | null;
  eat_in?: boolean | null;
  payment_timing?: string | null;
  payment_method?: string | null;
  fulfillment_method?: string | null;
  reconciliation_status?: string;
  is_claim_pending?: boolean;
  claim_transaction_id?: string;
  created_at: string;
  updated_at: string;
  client: {
    id: string;
    user: {
      id: string;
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
    address: {
      id: string;
      address_line_1: string;
      address_line_2?: string;
      city: string;
      state: string;
      postal_code: string;
      country: string;
    };
  };
  delivery_address: {
    id: string;
    address_line_1: string;
    address_line_2?: string;
    city: string;
    state: string;
    postal_code: string;
    country: string;
  };
  assigned_agent?: {
    id: string;
    user: {
      id: string;
      first_name: string;
      last_name: string;
      email: string;
    };
  };
  order_items: OrderItem[];
  order_status_history: OrderStatusHistory[];
}

export interface OrderFilters {
  search?: string;
  status?: string;
  dateFrom?: string;
  dateTo?: string;
  [key: string]: any;
}

interface UseOrdersOptions {
  /** When false, skips the initial fetch (e.g. when user is not signed in). Default true. */
  enabled?: boolean;
  /** Optional server-side row cap (GET /orders?limit=N). */
  limit?: number;
  /** Initial GET /orders filters. Pass a stable object so the mount fetch does not loop. */
  filters?: OrderFilters;
}

interface UseOrdersReturn {
  orders: Order[];
  loading: boolean;
  error: string | null;
  fetchOrders: (filters?: OrderFilters) => Promise<void>;
  refreshOrders: (silent?: boolean) => Promise<void>;
}

export const useOrders = (options?: UseOrdersOptions): UseOrdersReturn => {
  const enabled = options?.enabled !== false;
  const limit = options?.limit;
  const initialFilters = options?.filters;
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState<string | null>(null);
  const [lastFilters, setLastFilters] = useState<OrderFilters | undefined>(
    initialFilters
  );
  const apiClient = useApiClient();

  const fetchOrders = useCallback(
    async (filters?: OrderFilters, silent = false) => {
      if (!silent) {
        setLoading(true);
        setError(null);
      }
      setLastFilters(filters);

      try {
        if (!apiClient) {
          if (!silent) setError('API client not available');
          return;
        }

        const queryParams = new URLSearchParams();

        if (filters && Object.keys(filters).length > 0) {
          // Clean up filters - remove empty values
          const cleanFilters = Object.entries(filters).reduce(
            (acc, [key, value]) => {
              if (value !== '' && value !== null && value !== undefined) {
                acc[key] = value;
              }
              return acc;
            },
            {} as any
          );

          if (Object.keys(cleanFilters).length > 0) {
            queryParams.append('filters', JSON.stringify(cleanFilters));
          }
        }

        if (typeof limit === 'number' && limit > 0) {
          queryParams.append('limit', String(limit));
        }

        const url = queryParams.toString()
          ? `/orders?${queryParams.toString()}`
          : '/orders';

        const response = await apiClient.get(url);

        if (response.data.success) {
          setOrders(response.data.orders || []);
        } else if (!silent) {
          setError(response.data.error || 'Failed to fetch orders');
        }
      } catch (err: any) {
        if (silent) return;
        console.error('Error fetching orders:', err);
        setError(err.message || 'An error occurred while fetching orders');
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [apiClient, limit]
  );

  const refreshOrders = useCallback(async (silent = false) => {
    await fetchOrders(lastFilters, silent);
  }, [fetchOrders, lastFilters]);

  useEffect(() => {
    if (enabled) {
      fetchOrders(initialFilters);
    } else {
      setLoading(false);
    }
  }, [enabled, fetchOrders, initialFilters]);

  return {
    orders,
    loading,
    error,
    fetchOrders,
    refreshOrders,
  };
};

import { useCallback, useEffect, useState } from 'react';
import { useApiClient } from './useApiClient';
import { useBackendOrders } from './useBackendOrders';
import { useCurrentLocation } from './useCurrentLocation';
import { useDistanceMatrix } from './useDistanceMatrix';

/** Agent-facing order item: only category, weight, dimensions, is_fragile, is_perishable (no name, image, brand). */
export interface OrderItem {
  id: string;
  quantity: number;
  special_instructions?: string;
  item?: {
    weight?: number;
    weight_unit?: string;
    dimensions?: string;
    is_fragile?: boolean;
    is_perishable?: boolean;
    item_sub_category?: {
      name: string;
      item_category?: { name: string };
    };
  };
}

export interface Client {
  id: string;
  user: {
    id: string;
    first_name: string;
    last_name: string;
    email: string;
    phone_number?: string;
  };
}

export interface Business {
  id: string;
  name: string;
  user: {
    id: string;
    first_name: string;
    last_name: string;
    email: string;
  };
}

export interface BusinessLocation {
  id: string;
  name: string;
  location_type: string;
  address: {
    id: string;
    address_line_1: string;
    address_line_2: string | null;
    city: string;
    state: string;
    postal_code: string;
    country: string;
    instructions?: string;
  };
}

export interface Address {
  id: string;
  address_line_1: string;
  address_line_2: string | null;
  city: string;
  state: string;
  postal_code: string;
  country: string;
  instructions?: string;
}

export interface Order {
  id: string;
  order_number: string;
  client_id: string;
  business_id: string;
  business_location_id: string;
  assigned_agent_id?: string;
  delivery_address_id: string;
  subtotal?: number; // Optional for agents
  base_delivery_fee?: number; // Optional for agents
  per_km_delivery_fee?: number; // Optional for agents
  tax_amount: number;
  total_amount?: number; // Optional for agents
  currency: string;
  current_status: string;
  estimated_delivery_time?: string;
  actual_delivery_time?: string;
  special_instructions?: string;
  preferred_delivery_time?: string;
  requires_fast_delivery: boolean;
  payment_status?: string;
  verified_agent_delivery?: boolean;
  created_at: string;
  updated_at: string;
  delivery_commission?: number; // Computed field for agents
  agent_hold_amount?: number; // Amount required by agent to claim this order
  /** Approximate km from agent GPS to pickup (open orders). */
  pickup_distance_km?: number | null;
  /** Local recipient when the payer bought for someone else. */
  recipient_name?: string | null;
  recipient_phone?: string | null;
  is_third_party_recipient?: boolean | null;
  is_diaspora_order?: boolean | null;
  /**
   * Who to contact at handover. The backend swaps in the recipient and hides
   * the payer's phone when the two are different people.
   */
  delivery_contact?: {
    name: string;
    phone: string | null;
    is_recipient: boolean;
  } | null;
  client: Client;
  business: Business;
  business_location: BusinessLocation;
  delivery_address: Address;
  order_items: OrderItem[];
  order_holds?: Array<{
    id: string;
    delivery_fees: number;
    currency: string;
    status: string;
  }>; // Optional for agents
  order_status_history?: Array<{
    id: string;
    order_id: string;
    status: string;
    previous_status: string | null;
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
  }>;
}

export interface OrdersResponse {
  success: boolean;
  orders: Order[];
  message?: string;
}

export interface PickUpOrderResponse {
  success: boolean;
  order: Order;
  message: string;
}

export interface ClaimAvailabilityResult {
  success: boolean;
  orderOpenStatus: boolean;
  hasEnoughFundsForHold: boolean;
  needsTopUpToClaim: boolean;
  holdAmount: number;
  message: string;
}

// Helper function to categorize orders by status
const categorizeOrders = <T extends Order>(orders: T[]) => {
  const categorized = {
    active: [] as T[],
    inProgress: [] as T[],
    completed: [] as T[],
    cancelled: [] as T[],
  };

  orders.forEach((order) => {
    switch (order.current_status) {
      case 'assigned_to_agent':
      case 'picked_up':
      case 'in_transit':
      case 'out_for_delivery':
        categorized.active.push(order);
        break;
      case 'delivered':
      case 'complete':
        categorized.completed.push(order);
        break;
      case 'cancelled':
      case 'failed':
      case 'refunded':
        categorized.cancelled.push(order);
        break;
      default:
        // Any other status goes to in progress
        categorized.inProgress.push(order);
        break;
    }
  });

  // Sort orders by creation date (newest first)
  Object.keys(categorized).forEach((key) => {
    categorized[key as keyof typeof categorized].sort(
      (a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
  });

  return categorized;
};

export interface UseAgentOrdersOptions {
  /**
   * When true, skips GET /orders on mount. Use when a parent already loaded
   * the list (e.g. OrdersPage + AgentActions per card).
   */
  skipInitialListFetch?: boolean;
  /**
   * When true, asks GET /orders only for orders still in play (not delivered,
   * complete, cancelled, failed or refunded). Home uses this: it renders the
   * active carousel only, so it must not download the agent's whole history.
   */
  activeOnly?: boolean;
}

/** Statuses that `categorizeOrders` files under completed / cancelled. */
export const AGENT_FINISHED_ORDER_STATUSES = [
  'delivered',
  'complete',
  'cancelled',
  'failed',
  'refunded',
] as const;

const ACTIVE_ONLY_FILTERS = JSON.stringify({
  current_status: { _nin: AGENT_FINISHED_ORDER_STATUSES },
});

export const useAgentOrders = (options?: UseAgentOrdersOptions) => {
  const skipInitialListFetch = options?.skipInitialListFetch === true;
  const activeOnly = options?.activeOnly === true;
  const [orders, setOrders] = useState<Order[]>([]);
  const [, setOrdersWithDistance] = useState<
    (Order & {
      deliveryDistance: string;
      deliveryEstTime: string;
      businessDistance: string;
      businessEstTime: string;
    })[]
  >([]);
  const [categorizedOrders, setCategorizedOrders] = useState({
    active: [] as (Order & {
      deliveryDistance: string;
      deliveryEstTime: string;
      businessDistance: string;
      businessEstTime: string;
    })[],
    inProgress: [] as (Order & {
      deliveryDistance: string;
      deliveryEstTime: string;
      businessDistance: string;
      businessEstTime: string;
    })[],
    completed: [] as (Order & {
      deliveryDistance: string;
      deliveryEstTime: string;
      businessDistance: string;
      businessEstTime: string;
    })[],
    cancelled: [] as (Order & {
      deliveryDistance: string;
      deliveryEstTime: string;
      businessDistance: string;
      businessEstTime: string;
    })[],
  });
  const [loading, setLoading] = useState(!skipInitialListFetch);
  const [error, setError] = useState<string | null>(null);

  const apiClient = useApiClient();
  const {
    pickUpOrder: backendPickUpOrder,
    startTransit,
    outForDelivery,
    deliverOrder,
    failDelivery,
  } = useBackendOrders();

  // Get current location
  const { location: currentLocation, getCurrentLocation } = useCurrentLocation(
    10 * 60 * 1000
  );

  const fetchAllOrders = useCallback(async () => {
    if (!apiClient) {
      setError('API client not available');
      return [];
    }

    setLoading(true);
    setError(null);

    try {
      const response = activeOnly
        ? await apiClient.get<OrdersResponse>('/orders', {
            params: { filters: ACTIVE_ONLY_FILTERS },
          })
        : await apiClient.get<OrdersResponse>('/orders');

      if (response.data.success) {
        const allOrders = response.data.orders;
        setOrders(allOrders);
        // Initially categorize without distance info - will be updated when distance calculation completes
        const categorized = categorizeOrders(allOrders);
        setCategorizedOrders(categorized as any);
        return allOrders;
      } else {
        setError('Failed to fetch orders');
        setOrders([]);
        setCategorizedOrders({
          active: [],
          inProgress: [],
          completed: [],
          cancelled: [],
        });
        return [];
      }
    } catch (err: any) {
      console.error('Error fetching orders:', err);
      setError(
        err.response?.data?.error || err.message || 'Failed to fetch orders'
      );
      setOrders([]);
      setCategorizedOrders({
        active: [],
        inProgress: [],
        completed: [],
        cancelled: [],
      });
      return [];
    } finally {
      setLoading(false);
    }
  }, [apiClient, activeOnly]);

  useEffect(() => {
    if (skipInitialListFetch) return;
    setTimeout(() => {
      fetchAllOrders();
    }, 0);
  }, [fetchAllOrders, skipInitialListFetch]);

  const pickUpOrder = useCallback(
    async (orderId: string) => {
      if (!apiClient) {
        throw new Error('API client not available');
      }

      try {
        const response = await backendPickUpOrder({
          orderId,
        });

        if (response.success) {
          // Refresh all orders after successful pickup
          await fetchAllOrders();
          return response.order;
        } else {
          throw new Error(response.message || 'Failed to pick up order');
        }
      } catch (error: any) {
        const errorMessage =
          error.response?.data?.error ||
          error.message ||
          'Failed to pick up order';
        console.error('Error picking up order:', errorMessage);
        throw new Error(errorMessage);
      }
    },
    [apiClient, backendPickUpOrder, fetchAllOrders]
  );

  const updateOrderStatusAction = useCallback(
    async (
      orderId: string,
      status: string,
      notes?: string,
      failure_reason_id?: string,
      onReimbursement?: (reimbursement: { amount: number; currency: string; status?: 'pending' | 'approved' | 'rejected' | null; rejection_reason?: string | null }) => void
    ) => {
      try {
        let response;

        switch (status) {
          case 'in_transit':
            response = await startTransit({ orderId, notes });
            break;
          case 'out_for_delivery':
            response = await outForDelivery({ orderId, notes });
            break;
          case 'delivered':
            response = await deliverOrder({ orderId, notes });
            break;
          case 'failed':
            response = await failDelivery({
              orderId,
              notes,
              failure_reason_id,
            });
            break;
          default:
            throw new Error(`Unsupported status transition: ${status}`);
        }

        if (response.success) {
          if (response.reimbursement) onReimbursement?.(response.reimbursement);
          // Refresh all orders after status update
          if (status === 'failed') {
            // The delivery is already failed; a refresh error must not report the action as failed.
            await fetchAllOrders().catch((err: unknown) => console.error(err));
          } else {
            await fetchAllOrders();
          }
          return response.order;
        } else {
          throw new Error(response.message || 'Failed to update order status');
        }
      } catch (error) {
        console.error('Error updating order status:', error);
        throw error;
      }
    },
    [startTransit, outForDelivery, deliverOrder, failDelivery, fetchAllOrders]
  );

  const dropOrder = useCallback(
    async (orderId: string) => {
      if (!apiClient) throw new Error('API client not available');
      const response = await apiClient.post('/orders/drop_order', { orderId });
      if (response.data.success) {
        await fetchAllOrders(); // Refresh orders after dropping
        return response.data.order;
      }
      throw new Error(response.data.error || 'Failed to drop order');
    },
    [apiClient, fetchAllOrders]
  );

  const checkClaimAvailability = useCallback(
    async (orderId: string): Promise<ClaimAvailabilityResult> => {
      if (!apiClient) throw new Error('API client not available');
      const response = await apiClient.get<ClaimAvailabilityResult>(
        `/orders/${orderId}/claim-availability`
      );
      if (response.data.success) {
        return response.data;
      }
      const errorResponse = response.data as ClaimAvailabilityResult & {
        error?: string;
      };
      throw new Error(
        errorResponse.error ||
          errorResponse.message ||
          'Failed to check claim availability'
      );
    },
    [apiClient]
  );

  const getOrderForPickup = useCallback(
    async (orderId: string) => {
      if (!apiClient) throw new Error('API client not available');
      const claimAvailability = await checkClaimAvailability(orderId);
      if (!claimAvailability.orderOpenStatus) {
        throw new Error(
          claimAvailability.message || 'This order is no longer open for claim'
        );
      }
      if (!claimAvailability.hasEnoughFundsForHold) {
        throw new Error(
          claimAvailability.message || 'Top up is required before claiming'
        );
      }
      const response = await apiClient.post('/orders/claim_order', { orderId });
      if (response.data.success) {
        await fetchAllOrders(); // Refresh orders after claiming
        return response.data;
      }
      throw new Error(response.data.error || 'Failed to claim order');
    },
    [apiClient, checkClaimAvailability, fetchAllOrders]
  );

  const claimOrderWithTopup = useCallback(
    async (orderId: string, phoneNumber?: string) => {
      if (!apiClient) throw new Error('API client not available');
      const claimAvailability = await checkClaimAvailability(orderId);
      if (!claimAvailability.orderOpenStatus) {
        throw new Error(
          claimAvailability.message || 'This order is no longer open for claim'
        );
      }
      if (!claimAvailability.needsTopUpToClaim) {
        throw new Error(
          claimAvailability.message ||
            'This order can now be claimed without top up'
        );
      }
      const payload: { orderId: string; phone_number?: string } = { orderId };
      if (phoneNumber) {
        payload.phone_number = phoneNumber;
      }
      const response = await apiClient.post(
        '/orders/claim_order_with_topup',
        payload
      );
      if (response.data.success) {
        await fetchAllOrders(); // Refresh orders after claiming
        return response.data;
      }
      throw new Error(
        response.data.error || 'Failed to claim order with topup'
      );
    },
    [apiClient, checkClaimAvailability, fetchAllOrders]
  );

  const { fetchDistanceMatrix } = useDistanceMatrix();

  useEffect(() => {
    if (orders.length > 0) {
      (async () => {
        // Get current location if not already available
        let userLocation = currentLocation;
        if (!userLocation) {
          try {
            userLocation = await getCurrentLocation();
          } catch (error) {
            console.warn(error);
            // If we can't get current location, we'll still calculate distances between business and delivery addresses
          }
        }

        const deliveryAddressIds = orders.reduce((acc, order) => {
          if (!acc.includes(order.delivery_address_id)) {
            acc.push(order.delivery_address_id);
          }
          return acc;
        }, [] as string[]);

        const sourceAddressIds = orders.reduce((acc, order) => {
          if (!acc.includes(order.business_location.address.id)) {
            acc.push(order.business_location.address.id);
          }
          return acc;
        }, deliveryAddressIds);

        // Prepare distance matrix payload
        const distanceMatrixPayload: any = {
          destination_address_ids: sourceAddressIds,
        };

        // Use current location as origin if available
        if (userLocation) {
          distanceMatrixPayload.origin_address = userLocation.address;
        }

        const distanceMatrix = await fetchDistanceMatrix(
          distanceMatrixPayload,
          false
        ); // Use cache

        const ordersWithDistance = orders.map((order) => {
          const idx = distanceMatrix.destination_ids.indexOf(
            order.delivery_address_id
          );
          const sourceIdx = distanceMatrix.destination_ids.indexOf(
            order.business_location.address.id
          );

          return {
            ...order,
            deliveryDistance:
              idx !== -1
                ? distanceMatrix.rows[0].elements[idx].distance?.text || 'N/A'
                : 'N/A',
            deliveryEstTime:
              idx !== -1
                ? distanceMatrix.rows[0].elements[idx].duration?.text || 'N/A'
                : 'N/A',
            businessDistance:
              sourceIdx !== -1
                ? distanceMatrix.rows[0].elements[sourceIdx].distance?.text ||
                  'N/A'
                : 'N/A',
            businessEstTime:
              sourceIdx !== -1
                ? distanceMatrix.rows[0].elements[sourceIdx].duration?.text ||
                  'N/A'
                : 'N/A',
          };
        });

        setOrdersWithDistance(ordersWithDistance);

        // Update categorized orders with distance information
        const categorizedWithDistance = categorizeOrders(ordersWithDistance);
        setCategorizedOrders(categorizedWithDistance);
      })();
    }
  }, [orders, currentLocation]);

  return {
    orders,
    categorizedOrders,
    loading,
    error,
    refetch: fetchAllOrders,
    pickUpOrder,
    updateOrderStatusAction,
    checkClaimAvailability,
    getOrderForPickup,
    claimOrderWithTopup,
    dropOrder,
  };
};

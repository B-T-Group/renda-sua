import { rootNavigationRef } from '@/navigation/rootNavigationRef';
import type { AssistantContext } from './assistantChips';

/**
 * Build AssistantContext from the current mobile route.
 * Used by both the floating launcher and header icon.
 * Screens with loaded names (item / rental / order) should pass context
 * explicitly when opening chat; this is the route-param fallback.
 */
export function buildAssistantContextFromRoute(): AssistantContext | undefined {
  if (!rootNavigationRef.isReady()) return undefined;

  const currentRoute = rootNavigationRef.getCurrentRoute() as
    | { name?: string; params?: Record<string, unknown> }
    | undefined;
  if (!currentRoute) return undefined;

  if (currentRoute.name === 'InventoryItemDetail' && currentRoute.params) {
    const params = currentRoute.params;
    const inventoryId = params.inventoryItemId;
    if (typeof inventoryId !== 'string') return undefined;
    return {
      type: 'item_detail',
      inventoryId,
      itemName: typeof params.itemName === 'string' ? params.itemName : undefined,
    };
  }

  if (currentRoute.name === 'RentalListingDetail' && currentRoute.params) {
    const params = currentRoute.params;
    const listingId = params.listingId;
    if (typeof listingId !== 'string') return undefined;
    return {
      type: 'rental_listing',
      listingId,
      listingName: typeof params.listingName === 'string' ? params.listingName : undefined,
    };
  }

  if (currentRoute.name === 'OrderDetail' && currentRoute.params) {
    const params = currentRoute.params;
    const orderId = params.orderId;
    if (typeof orderId !== 'string') return undefined;
    return {
      type: 'order_detail',
      orderId,
      orderStatus: typeof params.orderStatus === 'string' ? params.orderStatus : undefined,
      orderNumber: typeof params.orderNumber === 'string' ? params.orderNumber : undefined,
    };
  }

  if (
    currentRoute.name === 'ClientOrders' ||
    currentRoute.name === 'Orders' ||
    currentRoute.name === 'AgentOrders'
  ) {
    return {
      type: 'orders_list',
      hasCompletedOrders: true,
    };
  }

  return undefined;
}

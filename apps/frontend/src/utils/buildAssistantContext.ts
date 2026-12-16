import type { AssistantContext } from './assistantChips';
import { getAssistantPageContext } from './assistantPageContext';

const ORDER_SUBPAGES = new Set(['awaiting-payment', 'confirmation', 'batch']);

/**
 * Build AssistantContext from the current web route pathname, merged with
 * any detail-page overlay (item name, listing name, order status).
 */
export function buildAssistantContextFromPath(pathname: string): AssistantContext | undefined {
  const overlay = getAssistantPageContext();
  const fromPath = contextFromPathname(pathname);
  if (!fromPath) return overlay;
  if (!overlay || overlay.type !== fromPath.type) return fromPath;
  return { ...fromPath, ...overlay } as AssistantContext;
}

function contextFromPathname(pathname: string): AssistantContext | undefined {
  if (pathname.startsWith('/items/')) {
    const inventoryId = pathname.split('/items/')[1]?.split('/')[0];
    if (inventoryId && !inventoryId.includes('place_order')) {
      return {
        type: 'item_detail',
        inventoryId,
      };
    }
  }

  if (pathname.startsWith('/rentals/')) {
    const listingId = pathname.split('/rentals/')[1]?.split('/')[0];
    if (listingId && listingId !== 'requests' && listingId !== 'request-submitted') {
      return {
        type: 'rental_listing',
        listingId,
      };
    }
  }

  if (pathname === '/orders') {
    return {
      type: 'orders_list',
      hasCompletedOrders: true,
    };
  }

  if (pathname.startsWith('/orders/') && !pathname.includes('/reorder')) {
    const orderId = pathname.split('/orders/')[1]?.split('/')[0];
    if (orderId && !ORDER_SUBPAGES.has(orderId)) {
      return {
        type: 'order_detail',
        orderId,
      };
    }
  }

  return undefined;
}

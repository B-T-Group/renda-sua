import React, { createContext, useContext } from 'react';

/**
 * When set to `/delegate`, order hooks rewrite `/orders…` → `/delegate/orders…`.
 * Empty string keeps owner paths unchanged.
 */
const OrdersApiPrefixContext = createContext('');

export const OrdersApiPrefixProvider = OrdersApiPrefixContext.Provider;

export function useOrdersApiPrefix(): string {
  return useContext(OrdersApiPrefixContext);
}

/** Join API prefix with an `/orders…` or location-scoped issues path. */
export function withOrdersApiPrefix(prefix: string, path: string): string {
  if (!prefix) return path;
  if (path.startsWith('/failed-deliveries/reasons')) return path;
  if (path.startsWith('/failed-pickups/reasons')) return path;
  if (
    path.startsWith('/orders') ||
    path.startsWith('/failed-deliveries') ||
    path.startsWith('/failed-pickups')
  ) {
    return `${prefix}${path}`;
  }
  return path;
}

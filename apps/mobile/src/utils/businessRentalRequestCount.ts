import { useSyncExternalStore } from 'react';

/**
 * Pending rental request count, published by Home's rental requests block so
 * the Requests tab badge (rent focus) needs no second fetch.
 */
let count = 0;
const listeners = new Set<() => void>();

export function publishBusinessRentalRequestCount(next: number): void {
  const value = Math.max(0, Math.floor(next));
  if (value === count) return;
  count = value;
  listeners.forEach((listener) => listener());
}

export function getBusinessRentalRequestCount(): number {
  return count;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useBusinessRentalRequestCount(): number {
  return useSyncExternalStore(subscribe, getBusinessRentalRequestCount, getBusinessRentalRequestCount);
}

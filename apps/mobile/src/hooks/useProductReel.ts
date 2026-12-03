import { useEffect, useState } from 'react';
import { fetchProductReel, type ProductReel } from '../services/reelsApi';

/**
 * The live reel for a product page, or null. Quiet on failure: a missing reel
 * must never get in the way of buying.
 */
export function useProductReel(
  inventoryItemId: string | undefined,
  enabled: boolean
): ProductReel | null {
  const [reel, setReel] = useState<ProductReel | null>(null);

  useEffect(() => {
    setReel(null);
    if (!enabled || !inventoryItemId) return;
    let cancelled = false;
    void fetchProductReel(inventoryItemId)
      .then((r) => {
        if (!cancelled) setReel(r);
      })
      .catch(() => {
        if (!cancelled) setReel(null);
      });
    return () => {
      cancelled = true;
    };
  }, [inventoryItemId, enabled]);

  return reel;
}

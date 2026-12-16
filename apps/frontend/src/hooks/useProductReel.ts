import { useEffect, useState } from 'react';
import { useApiClient } from './useApiClient';

export type ProductReel = {
  id: string;
  caption: string | null;
  video_url: string;
  thumbnail_url: string | null;
  duration_ms: number | null;
  width: number | null;
  height: number | null;
  business: { id: string; name: string };
};

/**
 * The live reel for a product page (GET /reels/product/:id), or null.
 * Quiet on failure: a missing reel must never get in the way of buying.
 */
export function useProductReel(
  inventoryItemId: string | null | undefined,
  enabled: boolean
): ProductReel | null {
  const apiClient = useApiClient();
  const [reel, setReel] = useState<ProductReel | null>(null);

  useEffect(() => {
    setReel(null);
    if (!enabled || !inventoryItemId || !apiClient) return;
    let cancelled = false;
    apiClient
      .get<{ success: boolean; data?: { reel: ProductReel | null } }>(
        `/reels/product/${encodeURIComponent(inventoryItemId)}`
      )
      .then((res) => {
        const next = res.data?.data?.reel;
        if (!cancelled) setReel(next?.video_url ? next : null);
      })
      .catch(() => {
        if (!cancelled) setReel(null);
      });
    return () => {
      cancelled = true;
    };
  }, [apiClient, inventoryItemId, enabled]);

  return reel;
}

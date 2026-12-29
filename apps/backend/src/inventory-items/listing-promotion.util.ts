/** Stored JSON on `business_inventory.promotion` */
export interface InventoryListingPromotion {
  promoted?: boolean;
  start?: string;
  end?: string;
  sponsored?: boolean;
}

/**
 * A listing promotion boosts ranking only while it is live: `promoted` is true and
 * `now` is inside its optional [start, end] window. Expired, not-yet-started, or
 * `promoted: false` payloads do not boost.
 */
export function isPromotionActiveAt(
  promotion: InventoryListingPromotion | null | undefined,
  nowMs: number
): boolean {
  if (!promotion || promotion.promoted !== true) return false;
  if (promotion.start) {
    const s = Date.parse(String(promotion.start));
    if (Number.isFinite(s) && nowMs < s) return false;
  }
  if (promotion.end) {
    const e = Date.parse(String(promotion.end));
    if (Number.isFinite(e) && nowMs > e) return false;
  }
  return true;
}

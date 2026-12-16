/**
 * Product title limit. Keep in step with `PRODUCT_TITLE_MAX_LENGTH` in
 * `apps/backend/src/common/product-title.ts` (the API answers 400
 * `ITEM_TITLE_TOO_LONG` above it).
 */
export const PRODUCT_TITLE_MAX_LENGTH = 80;

/** The counter appears once the title is within this many characters of the limit. */
export const PRODUCT_TITLE_COUNTER_WINDOW = 16;

export type ProductTitleState = 'quiet' | 'counter' | 'tooLong' | 'legacyLong';

/**
 * - `quiet`: far from the limit, show nothing.
 * - `counter`: close to (or exactly at) the limit, show "72/80".
 * - `tooLong`: over the limit and the seller changed the title: must be shortened.
 * - `legacyLong`: over the limit but unchanged from what is already saved: the server
 *   still accepts it, so only a gentle hint (never block the save).
 */
export function productTitleState(value: string, savedValue?: string | null): ProductTitleState {
  const length = value.trim().length;
  if (length > PRODUCT_TITLE_MAX_LENGTH) {
    const unchanged = savedValue != null && value.trim() === savedValue.trim();
    return unchanged ? 'legacyLong' : 'tooLong';
  }
  return length >= PRODUCT_TITLE_MAX_LENGTH - PRODUCT_TITLE_COUNTER_WINDOW ? 'counter' : 'quiet';
}

/** True when saving must be blocked: a new or changed title over the limit. */
export function isProductTitleBlocked(value: string, savedValue?: string | null): boolean {
  return productTitleState(value, savedValue) === 'tooLong';
}

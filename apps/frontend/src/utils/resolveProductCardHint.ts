export type ProductCardHintInput = {
  quantity?: number | null;
  isFood?: boolean;
  foodOpen?: boolean | null;
  hasDeal?: boolean;
  /** When true, deal is already shown via strikethrough price — skip deal badge. */
  hasStrikethroughDeal?: boolean;
  openingSoon?: boolean;
  used?: boolean;
  fulfillmentHint?: string | null;
  /**
   * Grid / legacy callers keep an early "kitchen open" hint. List cards pass
   * false so food-open is not used as the single body badge (#946).
   */
  includeFoodOpen?: boolean;
};

export type ProductCardHint =
  | { id: 'food_closed' }
  | { id: 'food_open' }
  | { id: 'opening_soon' }
  | { id: 'low_stock'; count: number }
  | { id: 'check_availability' }
  | { id: 'used' }
  | { id: 'deal' }
  | { id: 'fulfillment'; label: string };

const LOW_STOCK_MAX = 5;

/** One contextual line for a product card. Earlier reasons win. */
export function resolveProductCardHint(
  input: ProductCardHintInput
): ProductCardHint | null {
  if (input.isFood && input.foodOpen === false) return { id: 'food_closed' };
  if (input.includeFoodOpen !== false && input.isFood && input.foodOpen === true) {
    return { id: 'food_open' };
  }
  if (input.openingSoon) return { id: 'opening_soon' };
  const quantity = input.quantity;
  if (typeof quantity === 'number' && quantity > 0 && quantity <= LOW_STOCK_MAX) {
    return { id: 'low_stock', count: quantity };
  }
  if (quantity === 0) return { id: 'check_availability' };
  if (input.used) return { id: 'used' };
  if (input.hasDeal && !input.hasStrikethroughDeal) return { id: 'deal' };
  if (input.fulfillmentHint) {
    return { id: 'fulfillment', label: input.fulfillmentHint };
  }
  return null;
}

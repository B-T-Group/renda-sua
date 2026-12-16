import type { CheckoutGroup, CheckoutTaxPreviewLine } from '../types/checkout';

export interface TaxPreviewLineRef {
  inventoryItemId: string;
  variantId?: string | null;
  /** Quantity on screen; a preview computed for another quantity is stale and ignored. */
  quantity?: number;
  /** Buyer unit price on screen; a preview priced differently (e.g. other fulfillment) is stale. */
  unitPrice?: number;
}

/**
 * The after-tax line for one cart line, or null when the server sent none (non-Canada,
 * pay at delivery, estimate unavailable). Matches by inventory id and option; the server may
 * retarget an option to its own stock row, so when no id matches and the group has one preview
 * line per cart line, the line at the same position is used (both lists keep cart order).
 */
export function findTaxPreviewLine(
  group: Pick<CheckoutGroup, 'tax_preview'> | null | undefined,
  line: TaxPreviewLineRef,
  index: number,
  lineCount: number
): CheckoutTaxPreviewLine | null {
  const items = group?.tax_preview?.items;
  if (!items?.length) return null;
  const found = matchTaxPreviewLine(items, line, index, lineCount);
  if (!found) return null;
  if (line.quantity != null && found.quantity !== line.quantity) return null;
  if (line.unitPrice != null && Math.abs(found.unit_price - line.unitPrice) > 0.005) return null;
  return found;
}

function matchTaxPreviewLine(
  items: CheckoutTaxPreviewLine[],
  line: TaxPreviewLineRef,
  index: number,
  lineCount: number
): CheckoutTaxPreviewLine | null {
  const variant = line.variantId?.trim() || null;
  const sameOption = (candidate: CheckoutTaxPreviewLine) =>
    !variant || !candidate.item_variant_id || candidate.item_variant_id === variant;
  const byId = items.filter(
    (candidate) => candidate.business_inventory_id === line.inventoryItemId && sameOption(candidate)
  );
  if (byId.length === 1) return byId[0];
  if (items.length === lineCount) return items[index] ?? null;
  return null;
}

export interface AfterTaxParts {
  /** Line total after tax. */
  total: number;
  /** After-tax price of one unit; null when the quantity is 1 (the total says it all). */
  each: number | null;
}

/** What to show for a preview line; null when it would not tell the buyer anything new. */
export function afterTaxParts(line: CheckoutTaxPreviewLine | null): AfterTaxParts | null {
  if (!line || !Number.isFinite(line.line_total_after_tax) || line.line_total_after_tax <= 0) {
    return null;
  }
  return {
    total: line.line_total_after_tax,
    each: line.quantity > 1 ? line.unit_price_after_tax : null,
  };
}

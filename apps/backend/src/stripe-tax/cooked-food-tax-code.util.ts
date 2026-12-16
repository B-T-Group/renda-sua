import {
  STRIPE_TAX_CODE_GENERAL_TANGIBLE,
  STRIPE_TAX_CODE_PREPARED_FOOD,
} from './stripe-tax.constants';
import { alcoholStripeTaxCode, AlcoholTaxInput } from './alcohol-tax-code.util';

/** True when a tax code is missing or is the general tangible-goods default. */
export function isDefaultStripeTaxCode(code: unknown): boolean {
  if (code == null) return true;
  if (typeof code !== 'string') return false;
  const trimmed = code.trim();
  return trimmed === '' || trimmed === STRIPE_TAX_CODE_GENERAL_TANGIBLE;
}

function normalize(code: unknown): string | null {
  if (typeof code !== 'string') return null;
  const trimmed = code.trim();
  return trimmed === '' ? null : trimmed;
}

/**
 * Tax code an item should be saved with, or `undefined` when the stored code
 * should be left as is.
 *
 * - Cooked food with no code or the general default gets the prepared-food code.
 *   A non-default code chosen by the seller is never overridden.
 * - An item that stops being cooked food and still carries the prepared-food
 *   code goes back to the general default.
 */
export function resolveItemStripeTaxCode(params: {
  isCookedFood: boolean;
  wasCookedFood: boolean;
  /** Tax code the client sent on this save (ignored when `taxCodeProvided` is false). */
  requestedTaxCode: unknown;
  taxCodeProvided: boolean;
  /** Tax code currently stored (updates only). */
  existingTaxCode?: unknown;
}): string | undefined {
  const effective = params.taxCodeProvided
    ? normalize(params.requestedTaxCode)
    : normalize(params.existingTaxCode);

  if (params.isCookedFood) {
    return isDefaultStripeTaxCode(effective)
      ? STRIPE_TAX_CODE_PREPARED_FOOD
      : undefined;
  }
  if (params.wasCookedFood && effective === STRIPE_TAX_CODE_PREPARED_FOOD) {
    return STRIPE_TAX_CODE_GENERAL_TANGIBLE;
  }
  return undefined;
}

/**
 * Order-time tax code for a line: a cooked-food item with no code or the
 * general default is taxed as prepared food; an alcohol item (by category,
 * subcategory or name) with no code or the general default is taxed with the
 * Stripe alcoholic-beverage code (wine, beer/malt or spirits). A non-default
 * code chosen by the seller is always kept.
 */
export function stripeTaxCodeForOrderLine(
  stored: string | null | undefined,
  isCookedFood: boolean,
  alcohol?: AlcoholTaxInput | null
): string {
  if (isCookedFood && isDefaultStripeTaxCode(stored)) {
    return STRIPE_TAX_CODE_PREPARED_FOOD;
  }
  if (!isCookedFood && alcohol && isDefaultStripeTaxCode(stored)) {
    const code = alcoholStripeTaxCode({ ...alcohol, stripeTaxCodeId: null });
    if (code) return code;
  }
  return normalize(stored) ?? STRIPE_TAX_CODE_GENERAL_TANGIBLE;
}

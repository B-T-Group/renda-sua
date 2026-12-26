/**
 * Pure helpers for the optional "What are you selling?" step that comes before the
 * photo in the add-item flow, and for how its values meet the AI suggestions later.
 *
 * Rules:
 * - A name or price the seller typed is never overwritten by the AI.
 * - The AI name is offered as a one-tap suggestion only when it differs.
 * - The AI may still turn cooked food on, even when the seller left it off.
 */
import type { AiReviewFormValues } from '../components/business/add-item/addItemFormValues';
import type { ImageItemSuggestions } from '../types/business/items';
import { FOOD_CATEGORY_NAME, FOOD_SUB_CATEGORY_NAME } from './foodAvailability';
import { buildAutofillHint } from './addItemPhotoFirst';
import {
  cookedDishSubcategory,
  menuSectionFor,
} from './restaurantMenuSections';

/** Backend limit for `hint` on `/ai/image-item-suggestions`. */
export const PRESTEP_HINT_MAX = 200;

/** What the seller typed on the step before the photo (empty when skipped). */
export interface PrestepEntry {
  name: string;
  price: string;
  /** Optional brand, size or other details the seller entered for AI analysis. */
  details?: string;
}

export const EMPTY_PRESTEP: PrestepEntry = { name: '', price: '' };

export function prestepHasInput(input: {
  name: string;
  price: string;
  isFoodItem: boolean;
  cookedPreset: boolean;
}): boolean {
  // A preset toggle is not seller input; a toggle the seller turned on is.
  return (
    !!input.name.trim() ||
    !!input.price.trim() ||
    (input.isFoodItem && !input.cookedPreset)
  );
}

/** Empty is fine (optional); otherwise a positive number, comma decimals allowed. */
export function isPrestepPriceValid(price: string): boolean {
  const raw = price.trim();
  if (!raw) return true;
  const n = Number.parseFloat(raw.replace(',', '.'));
  return Number.isFinite(n) && n > 0;
}

/** The name, trimmed and cut to the backend hint limit. Undefined when empty. */
export function prestepHint(name: string): string | undefined {
  const trimmed = name.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, PRESTEP_HINT_MAX).trim();
}

/** Hint for AI analysis: the seller's name plus any extra details they entered. */
export function sellerAutofillHint(seller: PrestepEntry): string | undefined {
  if (seller.details?.trim()) {
    return buildAutofillHint(seller.name, seller.details);
  }
  return prestepHint(seller.name);
}

/**
 * Save details entered from the photo step. Works with or without photos:
 * nothing is uploaded or analyzed until the seller continues from photos.
 */
export function saveSellerPhotoDetails(
  form: AiReviewFormValues,
  previous: PrestepEntry,
  input: { name: string; details?: string }
): { form: AiReviewFormValues; seller: PrestepEntry } | null {
  const name = input.name.trim();
  const details = (input.details ?? '').trim();
  if (!name) return null;
  const oldDetails = previous.details?.trim() ?? '';
  let description = form.description;
  // Keep the seller's details as a fallback description, replacing only the
  // fallback saved earlier. An AI or seller-written description stays as is.
  if (
    !description.trim() ||
    (oldDetails && description.trim() === oldDetails)
  ) {
    description = details;
  }
  return {
    form: { ...form, name, description },
    seller: { name, price: previous.price, ...(details ? { details } : {}) },
  };
}

/** Snapshot of the step when the seller leaves it: only real values count. */
export function capturePrestep(form: { name: string; price: string }): PrestepEntry {
  return {
    name: form.name.trim(),
    price: isPrestepPriceValid(form.price) ? form.price.trim() : '',
  };
}

function normalizeName(value: string | null | undefined): string {
  return (value ?? '').trim().replace(/\s+/g, ' ');
}

/**
 * The AI name to offer as a chip, or null. Only when the seller typed a name and the
 * AI name differs from what the card shows now (a casing or spelling fix counts).
 */
export function aiNameSuggestion(input: {
  sellerName: string;
  currentName: string;
  aiName?: string | null;
}): string | null {
  if (!normalizeName(input.sellerName)) return null;
  const ai = normalizeName(input.aiName);
  if (!ai) return null;
  return ai === normalizeName(input.currentName) ? null : ai;
}

/** Which gold pill the card shows when the seller's own values were kept. */
export type KeptPill = 'nameAndPrice' | 'name' | null;

export function keptPill(input: {
  prestep: PrestepEntry;
  currentName: string;
  currentPrice: string;
}): KeptPill {
  const nameKept =
    !!input.prestep.name &&
    normalizeName(input.currentName) === normalizeName(input.prestep.name);
  const priceKept = isPriceKept(input.prestep, input.currentPrice);
  if (nameKept && priceKept) return 'nameAndPrice';
  if (nameKept) return 'name';
  return null;
}

/** True while the card still shows the price the seller typed before the photo. */
export function isPriceKept(prestep: PrestepEntry, currentPrice: string): boolean {
  return !!prestep.price && currentPrice.trim() === prestep.price;
}

/** Cooked food after an AI answer: the seller's "on" stays on, and the AI can turn it on. */
export function resolveFoodItem(sellerOn: boolean, aiSaysFood?: boolean | null): boolean {
  return sellerOn || aiSaysFood === true;
}

/**
 * Menu section of a cooked dish after an AI answer. The AI picks from the fixed restaurant
 * sections; anything else becomes "Local Dishes" (Other dishes). A section the seller already
 * chose (anything but the default) is kept on late answers.
 */
export function cookedSectionAfterAi(
  current: string,
  aiSection: string | null | undefined,
  preferEmptyOnly: boolean
): string {
  const kept = current.trim();
  const sellerChose =
    !!menuSectionFor(kept)?.dishSection && cookedDishSubcategory(kept) !== FOOD_SUB_CATEGORY_NAME;
  if (preferEmptyOnly && sellerChose) return cookedDishSubcategory(kept);
  if (aiSection?.trim()) return cookedDishSubcategory(aiSection);
  return kept ? cookedDishSubcategory(kept) : FOOD_SUB_CATEGORY_NAME;
}

/**
 * Merge an AI answer into the card.
 * - `preferEmptyOnly`: only fill lines that are still empty (late answers, re-runs).
 * - `prestep`: name / price the seller typed first are always kept, on every pass.
 */
export function mergeSuggestionForm(
  prev: AiReviewFormValues,
  data: ImageItemSuggestions,
  preferEmptyOnly: boolean,
  isFoodItem = false,
  prestep: PrestepEntry = EMPTY_PRESTEP
): AiReviewFormValues {
  const pick = (current: string, next?: string | null) =>
    preferEmptyOnly && current.trim() ? current : next?.trim() || current;
  const keep = (current: string, next?: string | null, sellerTyped = false) =>
    sellerTyped && current.trim() ? current : pick(current, next);
  const treatAsFood = resolveFoodItem(isFoodItem, data.isFoodItem);
  const aiPrice = data.price != null ? String(data.price) : null;
  return {
    ...prev,
    name: keep(prev.name, data.name, !!prestep.name),
    description: pick(prev.description, data.descriptionSuggestion),
    categoryName: treatAsFood
      ? FOOD_CATEGORY_NAME
      : pick(prev.categoryName, data.categoryName),
    subCategoryName: treatAsFood
      ? cookedSectionAfterAi(prev.subCategoryName, data.subCategoryName, preferEmptyOnly)
      : pick(prev.subCategoryName, data.subCategoryName),
    brandName: pick(prev.brandName, data.brandName),
    price:
      (prestep.price || preferEmptyOnly) && prev.price.trim()
        ? prev.price
        : aiPrice ?? prev.price,
    // Default is false; treat unset as empty so AI can mark used on first fill.
    isUsed:
      preferEmptyOnly && prev.isUsed
        ? prev.isUsed
        : data.isUsed === true,
  };
}

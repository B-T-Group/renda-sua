/**
 * Pure helpers for the photo-first "Add an item" flow:
 * Photos → Building (upload + AI, with extra-details fallback) → "Looks right?" card → Done.
 */

export const SALE_STEP = {
  photos: 0,
  building: 1,
  looks: 2,
  done: 3,
} as const;

export const SALE_STEP_COUNT = 4;

/** Visible seller-actionable steps: Step 1 (Photos) and Step 2 (Check and publish). */
export const SALE_VISIBLE_STEP_COUNT = 2;

export interface SaleStepDisplay {
  visibleStep: 1 | 2;
  totalSteps: typeof SALE_VISIBLE_STEP_COUNT;
}

/**
 * Maps internal wizard steps to the visible 2-step count.
 * Returns null for unnumbered states: Getting ready (loading) and Done (result).
 */
export function saleWizardStepDisplay(step: number): SaleStepDisplay | null {
  if (step === SALE_STEP.photos) {
    return { visibleStep: 1, totalSteps: SALE_VISIBLE_STEP_COUNT };
  }
  if (step === SALE_STEP.looks) {
    return { visibleStep: 2, totalSteps: SALE_VISIBLE_STEP_COUNT };
  }
  return null;
}

/** Backend limit for `hint` on `/ai/image-item-suggestions`. */
export const AUTOFILL_HINT_MAX = 200;

/** Draft step indices before the photo-first flow (version 2). */
const V2 = { review: 3, fulfillment: 4, publish: 5, done: 6 } as const;
/** Version 4 had an optional "Your item" step before Photos. */
const V4 = { item: 0, photos: 1, building: 2, looks: 3, done: 4 } as const;

/**
 * True when the AI could not reliably autofill from the photo alone
 * (failed request, missing name, or low confidence on the item name).
 */
export function needsExtraDetailsForAutofill(
  suggestions:
    | {
        name?: string | null;
        confidence?: { name?: 'high' | 'medium' | 'low' } | null;
      }
    | null
    | undefined
): boolean {
  if (!suggestions) return true;
  if (!suggestions.name?.trim()) return true;
  return suggestions.confidence?.name === 'low';
}

/**
 * Combine merchant-provided item name and optional extra details into a
 * trimmed hint within the backend 200-char limit.
 */
export function buildAutofillHint(
  name: string,
  extraDetails?: string
): string | undefined {
  const cleanName = name.trim().replace(/\s+/g, ' ');
  const cleanDetails = (extraDetails ?? '').trim().replace(/\s+/g, ' ');
  const combined =
    cleanName && cleanDetails
      ? `${cleanName} — ${cleanDetails}`
      : cleanName || cleanDetails;
  if (!combined) return undefined;
  return combined.slice(0, AUTOFILL_HINT_MAX).trim();
}

/**
 * Map a saved sale-wizard step onto the current steps.
 * Versions 1–2 used Photos, Description, Processing, Review, (Fulfillment), Publish, Done.
 * Version 3 used Photos, Building, Looks right, Done.
 * Version 4 used Your item, Photos, Building, Looks right, Done.
 * Version 5 uses Photos, Building, Looks right, Done.
 * A live building screen is never restored: without a server draft the merchant restarts
 * from the photos (they are kept), with one they land on the card.
 */
export function restoreSaleWizardStep(input: {
  step: number;
  stepVersion?: number;
  hasCreatedItem: boolean;
}): number {
  const version = input.stepVersion ?? 1;
  let step = input.step;
  if (version < 3) {
    // Version 1 had no fulfillment step (publish 4, done 5).
    if (version < 2 && step >= 4) step += 1;
    if (step >= V2.done) return SALE_STEP.done;
    if (step >= V2.review) {
      return input.hasCreatedItem ? SALE_STEP.looks : SALE_STEP.photos;
    }
    return SALE_STEP.photos;
  }
  if (version === 4) {
    if (step >= V4.done) return SALE_STEP.done;
    if (step === V4.looks && input.hasCreatedItem) return SALE_STEP.looks;
    return SALE_STEP.photos;
  }
  if (step >= SALE_STEP.done) return SALE_STEP.done;
  if (step === SALE_STEP.looks && input.hasCreatedItem) return SALE_STEP.looks;
  return SALE_STEP.photos;
}

/** Key for "these exact photos were already processed". */
export function photoSetKey(
  imageIds: Array<string | null | undefined>
): string {
  return imageIds.map((id) => id ?? '').join('|');
}

export interface SimilarPriceHint {
  low: number;
  high: number;
  /** Middle price, offered as a one-tap fill. */
  suggested: number;
  count: number;
}

/** Price range of the store's own similar items. Null when none has a usable price. */
export function similarPriceHint(
  prices: Array<number | null | undefined>
): SimilarPriceHint | null {
  const valid = prices
    .filter(
      (p): p is number => typeof p === 'number' && Number.isFinite(p) && p > 0
    )
    .sort((a, b) => a - b);
  if (!valid.length) return null;
  const mid = Math.floor(valid.length / 2);
  const suggested =
    valid.length % 2 === 1
      ? valid[mid]
      : Math.round((valid[mid - 1] + valid[mid]) / 2);
  return {
    low: valid[0],
    high: valid[valid.length - 1],
    suggested,
    count: valid.length,
  };
}

/** How many similar items to look up for the price hint (one small request each). */
export const SIMILAR_PRICE_LOOKUPS = 3;

/**
 * After processing: open the card when the draft exists, even if the AI part failed
 * or ran late (the card says so and stays fully editable).
 */
export function shouldOpenLooksRight(input: {
  complete: boolean;
  failed: boolean;
  hasCreatedItem: boolean;
}): boolean {
  return input.complete && !input.failed && input.hasCreatedItem;
}

export type LooksRightProblem =
  | 'name'
  | 'price'
  | 'location'
  | 'shippingPrice'
  | 'deposit';

/** First thing that blocks Publish, in the order the card shows the fields. */
export function looksRightProblem(values: {
  name: string;
  price: string;
  locationId: string;
  shippingOk: boolean;
  depositOk: boolean;
}): LooksRightProblem | null {
  if (!values.name.trim()) return 'name';
  const price = Number.parseFloat(values.price.replace(',', '.'));
  if (Number.isNaN(price) || price <= 0) return 'price';
  if (!values.locationId) return 'location';
  if (!values.shippingOk) return 'shippingPrice';
  if (!values.depositOk) return 'deposit';
  return null;
}

/** Deposit percent is optional; when on it must be 1–25 (same rule as before). */
export function isDepositValid(enabled: boolean, percent: string): boolean {
  if (!enabled) return true;
  const n = Number.parseInt(percent, 10);
  return Number.isFinite(n) && n >= 1 && n <= 25;
}

/** What Home needs to offer "Resume draft". Null when there is nothing to resume. */
export interface ResumableSaleDraft {
  name: string | null;
  photoCount: number;
}

export function resumableSaleDraft(
  draft: {
    step: number;
    stepVersion?: number;
    savedAsDraft?: boolean;
    createdItemId?: string;
    imageIds: string[];
    assetUris?: string[];
    form?: { name?: string };
  } | null
): ResumableSaleDraft | null {
  if (!draft || draft.savedAsDraft) return null;
  const step = restoreSaleWizardStep({
    step: draft.step,
    stepVersion: draft.stepVersion,
    hasCreatedItem: !!draft.createdItemId,
  });
  if (step === SALE_STEP.done) return null;
  const photoCount = Math.max(
    draft.assetUris?.length ?? 0,
    draft.imageIds.filter(Boolean).length
  );
  const name = draft.form?.name?.trim() || null;
  if (!photoCount && !name && !draft.createdItemId) return null;
  return { name, photoCount };
}

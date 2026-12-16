import { describe, expect, it } from 'vitest';
import type { AiReviewFormValues } from '../components/business/add-item/addItemFormValues';
import {
  EMPTY_PRESTEP,
  PRESTEP_HINT_MAX,
  aiNameSuggestion,
  capturePrestep,
  isPriceKept,
  isPrestepPriceValid,
  keptPill,
  mergeSuggestionForm,
  prestepHasInput,
  prestepHint,
  resolveFoodItem,
} from './addItemPrestep';
import { FOOD_CATEGORY_NAME, FOOD_SUB_CATEGORY_NAME } from './foodAvailability';

const form = (over: Partial<AiReviewFormValues> = {}): AiReviewFormValues => ({
  name: '',
  description: '',
  categoryName: '',
  subCategoryName: '',
  brandName: '',
  price: '',
  quantity: '1',
  locationId: '',
  isUsed: false,
  initialDepositEnabled: false,
  initialDepositPercent: '',
  payAtPickupEnabled: true,
  shippingEnabled: false,
  shippingPrice: '',
  ...over,
});

const ai = {
  name: 'Samsung Galaxy A15 128 Go',
  price: 90000,
  categoryName: 'Electronics',
  subCategoryName: 'Phones',
  descriptionSuggestion: 'A phone.',
};

describe('mergeSuggestionForm', () => {
  it('fills everything on the first pass when the seller skipped the step', () => {
    const out = mergeSuggestionForm(form(), ai, false);
    expect(out.name).toBe('Samsung Galaxy A15 128 Go');
    expect(out.price).toBe('90000');
    expect(out.categoryName).toBe('Electronics');
  });

  it('keeps the seller name and price on the first (overwrite) pass', () => {
    const prestep = { name: 'Samsung A15 128 Go', price: '85000' };
    const out = mergeSuggestionForm(
      form({ name: 'Samsung A15 128 Go', price: '85000' }),
      ai,
      false,
      false,
      prestep
    );
    expect(out.name).toBe('Samsung A15 128 Go');
    expect(out.price).toBe('85000');
    // Other lines still come from the AI.
    expect(out.categoryName).toBe('Electronics');
    expect(out.description).toBe('A phone.');
  });

  it('keeps a seller name but takes the AI price when no price was typed', () => {
    const out = mergeSuggestionForm(
      form({ name: 'Ndolé au poisson' }),
      { ...ai, name: 'Ndolé royal au poisson', price: 3500 },
      false,
      false,
      { name: 'Ndolé au poisson', price: '' }
    );
    expect(out.name).toBe('Ndolé au poisson');
    expect(out.price).toBe('3500');
  });

  it('keeps an edited name on a later pass too', () => {
    const out = mergeSuggestionForm(
      form({ name: 'Samsung A15 (blue)' }),
      ai,
      true,
      false,
      { name: 'Samsung A15', price: '' }
    );
    expect(out.name).toBe('Samsung A15 (blue)');
  });

  it('lets the AI turn cooked food on when the seller left it off', () => {
    const out = mergeSuggestionForm(
      form({ categoryName: 'Groceries' }),
      { ...ai, isFoodItem: true },
      false,
      false,
      EMPTY_PRESTEP
    );
    expect(out.categoryName).toBe(FOOD_CATEGORY_NAME);
    expect(out.subCategoryName).toBe(FOOD_SUB_CATEGORY_NAME);
  });

  it('keeps the AI menu section for a cooked dish instead of forcing Local Dishes', () => {
    const out = mergeSuggestionForm(
      form({ categoryName: FOOD_CATEGORY_NAME, subCategoryName: FOOD_SUB_CATEGORY_NAME }),
      { ...ai, isFoodItem: true, categoryName: FOOD_CATEGORY_NAME, subCategoryName: 'Grilled & BBQ' },
      false,
      true
    );
    expect(out.subCategoryName).toBe('Grilled & BBQ');
  });

  it('maps an AI section outside the fixed list to Local Dishes (Other dishes)', () => {
    const out = mergeSuggestionForm(
      form(),
      { ...ai, isFoodItem: true, subCategoryName: 'Cuisine africaine' },
      false,
      true
    );
    expect(out.subCategoryName).toBe(FOOD_SUB_CATEGORY_NAME);
  });

  it('a late answer keeps the section the seller picked', () => {
    const out = mergeSuggestionForm(
      form({ categoryName: FOOD_CATEGORY_NAME, subCategoryName: 'Desserts & Pastries' }),
      { ...ai, isFoodItem: true, subCategoryName: 'Main Dishes' },
      true,
      true
    );
    expect(out.subCategoryName).toBe('Desserts & Pastries');
  });

  it('keeps cooked food on when the seller turned it on and the AI disagrees', () => {
    const out = mergeSuggestionForm(form(), { ...ai, isFoodItem: false }, false, true);
    expect(out.categoryName).toBe(FOOD_CATEGORY_NAME);
  });
});

describe('resolveFoodItem', () => {
  it('is on when either the seller or the AI says so', () => {
    expect(resolveFoodItem(false, true)).toBe(true);
    expect(resolveFoodItem(true, false)).toBe(true);
    expect(resolveFoodItem(false, false)).toBe(false);
    expect(resolveFoodItem(false, null)).toBe(false);
  });
});

describe('aiNameSuggestion', () => {
  it('is null when the seller typed no name', () => {
    expect(
      aiNameSuggestion({ sellerName: '', currentName: 'X', aiName: 'Y' })
    ).toBeNull();
  });
  it('is null when the AI name matches (spacing ignored)', () => {
    expect(
      aiNameSuggestion({
        sellerName: 'Samsung A15',
        currentName: 'Samsung  A15 ',
        aiName: 'Samsung A15',
      })
    ).toBeNull();
  });
  it('offers the AI name when it differs, including a casing fix', () => {
    expect(
      aiNameSuggestion({
        sellerName: 'samsung a15',
        currentName: 'samsung a15',
        aiName: 'Samsung A15',
      })
    ).toBe('Samsung A15');
  });
  it('disappears once the seller taps it', () => {
    expect(
      aiNameSuggestion({
        sellerName: 'samsung a15',
        currentName: 'Samsung A15',
        aiName: 'Samsung A15',
      })
    ).toBeNull();
  });
  it('is null without an AI name', () => {
    expect(
      aiNameSuggestion({ sellerName: 'A', currentName: 'A', aiName: null })
    ).toBeNull();
  });
});

describe('keptPill / isPriceKept', () => {
  const prestep = { name: 'Ndolé au poisson', price: '3500' };
  it('shows name and price when both are still the seller’s', () => {
    expect(
      keptPill({ prestep, currentName: 'Ndolé au poisson', currentPrice: '3500' })
    ).toBe('nameAndPrice');
  });
  it('shows name only when the price was not typed or was changed', () => {
    expect(
      keptPill({
        prestep: { ...prestep, price: '' },
        currentName: 'Ndolé au poisson',
        currentPrice: '3000',
      })
    ).toBe('name');
    expect(
      keptPill({ prestep, currentName: 'Ndolé au poisson', currentPrice: '4000' })
    ).toBe('name');
  });
  it('is null when the seller typed no name or took the suggestion', () => {
    expect(
      keptPill({ prestep: EMPTY_PRESTEP, currentName: 'X', currentPrice: '1' })
    ).toBeNull();
    expect(
      keptPill({ prestep, currentName: 'Ndolé royal', currentPrice: '3500' })
    ).toBeNull();
  });
  it('tracks the seller price', () => {
    expect(isPriceKept(prestep, '3500')).toBe(true);
    expect(isPriceKept(prestep, '3600')).toBe(false);
    expect(isPriceKept(EMPTY_PRESTEP, '3500')).toBe(false);
  });
});

describe('prestep input helpers', () => {
  it('treats a preset cooked switch as no input', () => {
    expect(
      prestepHasInput({ name: '', price: '', isFoodItem: true, cookedPreset: true })
    ).toBe(false);
    expect(
      prestepHasInput({ name: '', price: '', isFoodItem: true, cookedPreset: false })
    ).toBe(true);
    expect(
      prestepHasInput({ name: ' x ', price: '', isFoodItem: false, cookedPreset: false })
    ).toBe(true);
  });
  it('validates an optional positive price', () => {
    expect(isPrestepPriceValid('')).toBe(true);
    expect(isPrestepPriceValid('3500')).toBe(true);
    expect(isPrestepPriceValid('12,5')).toBe(true);
    expect(isPrestepPriceValid('0')).toBe(false);
    expect(isPrestepPriceValid('abc')).toBe(false);
  });
  it('captures trimmed values and drops an invalid price', () => {
    expect(capturePrestep({ name: '  Ndolé ', price: ' 3500 ' })).toEqual({
      name: 'Ndolé',
      price: '3500',
    });
    expect(capturePrestep({ name: '', price: '0' })).toEqual({ name: '', price: '' });
  });
  it('sends the name as a hint cut to the backend limit', () => {
    expect(prestepHint('   ')).toBeUndefined();
    expect(prestepHint(' Ndolé ')).toBe('Ndolé');
    expect(prestepHint('a'.repeat(250))).toHaveLength(PRESTEP_HINT_MAX);
  });
});

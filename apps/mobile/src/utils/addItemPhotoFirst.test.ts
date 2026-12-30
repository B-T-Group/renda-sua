import { describe, expect, it } from 'vitest';
import {
  AUTOFILL_HINT_MAX,
  SALE_STEP,
  SALE_STEP_COUNT,
  SALE_VISIBLE_STEP_COUNT,
  saleWizardStepDisplay,
  buildAutofillHint,
  isDepositValid,
  looksRightProblem,
  needsExtraDetailsForAutofill,
  photoSetKey,
  resumableSaleDraft,
  restoreSaleWizardStep,
  shouldOpenLooksRight,
  similarPriceHint,
} from './addItemPhotoFirst';

describe('restoreSaleWizardStep', () => {
  it('maps old description and processing steps back to photos', () => {
    expect(
      restoreSaleWizardStep({ step: 1, stepVersion: 2, hasCreatedItem: false })
    ).toBe(SALE_STEP.photos);
    expect(
      restoreSaleWizardStep({ step: 2, stepVersion: 2, hasCreatedItem: true })
    ).toBe(SALE_STEP.photos);
  });

  it('maps old review, fulfillment and publish onto the card when a draft exists', () => {
    for (const step of [3, 4, 5]) {
      expect(
        restoreSaleWizardStep({ step, stepVersion: 2, hasCreatedItem: true })
      ).toBe(SALE_STEP.looks);
      expect(
        restoreSaleWizardStep({ step, stepVersion: 2, hasCreatedItem: false })
      ).toBe(SALE_STEP.photos);
    }
  });

  it('bumps version 1 publish and done before mapping', () => {
    expect(restoreSaleWizardStep({ step: 4, hasCreatedItem: true })).toBe(
      SALE_STEP.looks
    );
    expect(restoreSaleWizardStep({ step: 5, hasCreatedItem: true })).toBe(
      SALE_STEP.done
    );
    expect(
      restoreSaleWizardStep({ step: 6, stepVersion: 2, hasCreatedItem: true })
    ).toBe(SALE_STEP.done);
  });

  it('starts at photos with 4 steps', () => {
    expect(SALE_STEP.photos).toBe(0);
    expect(SALE_STEP_COUNT).toBe(4);
  });

  it('never restores onto the building screen', () => {
    expect(
      restoreSaleWizardStep({
        step: SALE_STEP.building,
        stepVersion: 5,
        hasCreatedItem: true,
      })
    ).toBe(SALE_STEP.photos);
  });

  it('restores the card only with a server draft', () => {
    expect(
      restoreSaleWizardStep({
        step: SALE_STEP.looks,
        stepVersion: 5,
        hasCreatedItem: true,
      })
    ).toBe(SALE_STEP.looks);
    expect(
      restoreSaleWizardStep({
        step: SALE_STEP.looks,
        stepVersion: 5,
        hasCreatedItem: false,
      })
    ).toBe(SALE_STEP.photos);
  });

  it('maps version 3 drafts onto the 4-step indices', () => {
    // v3: photos 0, building 1, looks 2, done 3
    expect(
      restoreSaleWizardStep({ step: 0, stepVersion: 3, hasCreatedItem: false })
    ).toBe(SALE_STEP.photos);
    expect(
      restoreSaleWizardStep({ step: 1, stepVersion: 3, hasCreatedItem: true })
    ).toBe(SALE_STEP.photos);
    expect(
      restoreSaleWizardStep({ step: 2, stepVersion: 3, hasCreatedItem: true })
    ).toBe(SALE_STEP.looks);
    expect(
      restoreSaleWizardStep({ step: 2, stepVersion: 3, hasCreatedItem: false })
    ).toBe(SALE_STEP.photos);
    expect(
      restoreSaleWizardStep({ step: 3, stepVersion: 3, hasCreatedItem: true })
    ).toBe(SALE_STEP.done);
  });

  it('migrates version 4 drafts (with removed "Your item" step) cleanly', () => {
    // v4: item 0, photos 1, building 2, looks 3, done 4
    expect(
      restoreSaleWizardStep({ step: 0, stepVersion: 4, hasCreatedItem: false })
    ).toBe(SALE_STEP.photos);
    expect(
      restoreSaleWizardStep({ step: 1, stepVersion: 4, hasCreatedItem: false })
    ).toBe(SALE_STEP.photos);
    expect(
      restoreSaleWizardStep({ step: 3, stepVersion: 4, hasCreatedItem: true })
    ).toBe(SALE_STEP.looks);
    expect(
      restoreSaleWizardStep({ step: 3, stepVersion: 4, hasCreatedItem: false })
    ).toBe(SALE_STEP.photos);
    expect(
      restoreSaleWizardStep({ step: 4, stepVersion: 4, hasCreatedItem: true })
    ).toBe(SALE_STEP.done);
  });
});

describe('similarPriceHint', () => {
  it('returns null without a usable price', () => {
    expect(similarPriceHint([])).toBeNull();
    expect(similarPriceHint([null, 0, -5, Number.NaN, undefined])).toBeNull();
  });

  it('gives the range and the middle price', () => {
    expect(similarPriceHint([48000, 40000, 45000])).toEqual({
      low: 40000,
      high: 48000,
      suggested: 45000,
      count: 3,
    });
    expect(similarPriceHint([40000, 50000])).toEqual({
      low: 40000,
      high: 50000,
      suggested: 45000,
      count: 2,
    });
    expect(similarPriceHint([12000])).toEqual({
      low: 12000,
      high: 12000,
      suggested: 12000,
      count: 1,
    });
  });
});

describe('shouldOpenLooksRight', () => {
  it('opens the card once the draft exists and nothing failed', () => {
    expect(
      shouldOpenLooksRight({
        complete: true,
        failed: false,
        hasCreatedItem: true,
      })
    ).toBe(true);
    expect(
      shouldOpenLooksRight({
        complete: false,
        failed: false,
        hasCreatedItem: true,
      })
    ).toBe(false);
    expect(
      shouldOpenLooksRight({
        complete: true,
        failed: true,
        hasCreatedItem: true,
      })
    ).toBe(false);
    expect(
      shouldOpenLooksRight({
        complete: true,
        failed: false,
        hasCreatedItem: false,
      })
    ).toBe(false);
  });
});

describe('looksRightProblem', () => {
  const ok = {
    name: 'Speaker',
    price: '45000',
    locationId: 'loc-1',
    shippingOk: true,
    depositOk: true,
  };
  it('passes a complete card', () => {
    expect(looksRightProblem(ok)).toBeNull();
  });
  it('reports the first missing field in card order', () => {
    expect(looksRightProblem({ ...ok, name: '  ', price: '' })).toBe('name');
    expect(looksRightProblem({ ...ok, price: '0' })).toBe('price');
    expect(looksRightProblem({ ...ok, price: 'abc' })).toBe('price');
    expect(looksRightProblem({ ...ok, locationId: '' })).toBe('location');
    expect(looksRightProblem({ ...ok, shippingOk: false })).toBe(
      'shippingPrice'
    );
    expect(looksRightProblem({ ...ok, depositOk: false })).toBe('deposit');
  });
  it('accepts a comma decimal price', () => {
    expect(looksRightProblem({ ...ok, price: '12,5' })).toBeNull();
  });
});

describe('isDepositValid', () => {
  it('allows off, and 1 to 25 when on', () => {
    expect(isDepositValid(false, '')).toBe(true);
    expect(isDepositValid(true, '')).toBe(false);
    expect(isDepositValid(true, '0')).toBe(false);
    expect(isDepositValid(true, '1')).toBe(true);
    expect(isDepositValid(true, '25')).toBe(true);
    expect(isDepositValid(true, '26')).toBe(false);
  });
});

describe('photoSetKey', () => {
  it('keeps order and empty slots', () => {
    expect(photoSetKey(['a', null, 'b'])).toBe('a||b');
  });
});

describe('needsExtraDetailsForAutofill', () => {
  it('returns true when AI failed, returned no name, or has low name confidence', () => {
    expect(needsExtraDetailsForAutofill(null)).toBe(true);
    expect(needsExtraDetailsForAutofill(undefined)).toBe(true);
    expect(needsExtraDetailsForAutofill({ name: '' })).toBe(true);
    expect(needsExtraDetailsForAutofill({ name: '   ' })).toBe(true);
    expect(
      needsExtraDetailsForAutofill({
        name: 'Unknown item',
        confidence: { name: 'low' },
      })
    ).toBe(true);
  });

  it('returns false when AI returned a usable name with medium/high confidence', () => {
    expect(
      needsExtraDetailsForAutofill({
        name: 'Samsung Galaxy A15',
        confidence: { name: 'high' },
      })
    ).toBe(false);
    expect(
      needsExtraDetailsForAutofill({
        name: 'Ndolé au poisson',
        confidence: { name: 'medium' },
      })
    ).toBe(false);
    expect(needsExtraDetailsForAutofill({ name: 'Leather bag' })).toBe(false);
  });
});

describe('buildAutofillHint', () => {
  it('returns undefined for empty input and combines name + details within 200 chars', () => {
    expect(buildAutofillHint('   ', '')).toBeUndefined();
    expect(buildAutofillHint('  Samsung A15  ')).toBe('Samsung A15');
    expect(buildAutofillHint('Samsung A15', '128 Go noir')).toBe(
      'Samsung A15 — 128 Go noir'
    );
    const long = buildAutofillHint('A'.repeat(250));
    expect(long?.length).toBeLessThanOrEqual(AUTOFILL_HINT_MAX);
  });
});

describe('resumableSaleDraft', () => {
  const base = { step: 0, stepVersion: 5, imageIds: [] as string[] };
  it('is null with nothing saved', () => {
    expect(resumableSaleDraft(null)).toBeNull();
    expect(resumableSaleDraft(base)).toBeNull();
  });
  it('is null for finished or saved-for-later runs', () => {
    expect(
      resumableSaleDraft({ ...base, step: SALE_STEP.done, assetUris: ['a'] })
    ).toBeNull();
    expect(
      resumableSaleDraft({ ...base, savedAsDraft: true, assetUris: ['a'] })
    ).toBeNull();
  });
  it('offers photos and the name when present', () => {
    expect(resumableSaleDraft({ ...base, assetUris: ['a', 'b'] })).toEqual({
      name: null,
      photoCount: 2,
    });
    expect(
      resumableSaleDraft({
        ...base,
        step: SALE_STEP.looks,
        createdItemId: 'i',
        imageIds: ['x'],
        form: { name: ' Speaker ' },
      })
    ).toEqual({ name: 'Speaker', photoCount: 1 });
  });
  it('migrates a v4 draft that had a typed name before any photo', () => {
    expect(
      resumableSaleDraft({
        step: 0,
        stepVersion: 4,
        imageIds: [],
        form: { name: 'Ndolé' },
      })
    ).toEqual({ name: 'Ndolé', photoCount: 0 });
  });
  it('still reads version 3 drafts on the card', () => {
    expect(
      resumableSaleDraft({
        step: 2,
        stepVersion: 3,
        createdItemId: 'i',
        imageIds: ['x'],
        form: { name: 'Speaker' },
      })
    ).toEqual({ name: 'Speaker', photoCount: 1 });
  });
});


describe('saleWizardStepDisplay', () => {
  it('counts only seller-actionable steps (2 total) and hides wait/done', () => {
    expect(SALE_VISIBLE_STEP_COUNT).toBe(2);
    expect(saleWizardStepDisplay(SALE_STEP.photos)).toEqual({
      visibleStep: 1,
      totalSteps: 2,
    });
    expect(saleWizardStepDisplay(SALE_STEP.building)).toBeNull();
    expect(saleWizardStepDisplay(SALE_STEP.looks)).toEqual({
      visibleStep: 2,
      totalSteps: 2,
    });
    expect(saleWizardStepDisplay(SALE_STEP.done)).toBeNull();
  });
});

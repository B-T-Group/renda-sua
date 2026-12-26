import {
  AUTOFILL_HINT_MAX,
  buildAutofillHint,
  needsExtraDetailsForAutofill,
} from '../../../../utils/productCreateProcessing';

describe('photo-first AI autofill fallback helpers (web)', () => {
  it('flags missing suggestions, empty name, or low name confidence as needing extra details', () => {
    expect(needsExtraDetailsForAutofill(null)).toBe(true);
    expect(needsExtraDetailsForAutofill(undefined)).toBe(true);
    expect(needsExtraDetailsForAutofill({ name: '' })).toBe(true);
    expect(needsExtraDetailsForAutofill({ name: '  ' })).toBe(true);
    expect(
      needsExtraDetailsForAutofill({
        name: 'Item',
        confidence: { name: 'low' },
      })
    ).toBe(true);
  });

  it('accepts medium/high confidence names without extra details', () => {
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
  });

  it('builds a clean trimmed hint capped at 200 characters', () => {
    expect(buildAutofillHint('  ', '  ')).toBeUndefined();
    expect(buildAutofillHint('  Ndolé  ')).toBe('Ndolé');
    expect(buildAutofillHint('Ndolé', 'avec poisson braisé')).toBe(
      'Ndolé — avec poisson braisé'
    );
    const clamped = buildAutofillHint('X'.repeat(240));
    expect(clamped?.length).toBeLessThanOrEqual(AUTOFILL_HINT_MAX);
  });
});

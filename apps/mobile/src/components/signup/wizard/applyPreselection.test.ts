import { describe, expect, it } from 'vitest';
import { applySignupPreselection } from './applyPreselection';
import { createDefaultSignupValues } from './types';

const base = () => createDefaultSignupValues('CM');

describe('applySignupPreselection', () => {
  it('does nothing without a preselected persona', () => {
    const v = base();
    expect(applySignupPreselection(v, undefined)).toBe(v);
    expect(applySignupPreselection(v, {})).toBe(v);
  });

  it('selects the persona only', () => {
    const out = applySignupPreselection(base(), { preselectedPersona: 'agent' });
    expect(out.personas).toEqual(['agent']);
  });

  it('business + rent_items sets the main interest (pre-signup "Rent")', () => {
    const out = applySignupPreselection(base(), {
      preselectedPersona: 'business',
      preselectedMainInterest: 'rent_items',
    });
    expect(out.personas).toEqual(['business']);
    expect(out.business.mainInterest).toBe('rent_items');
  });

  it('ignores a main interest for non-business personas', () => {
    const v = base();
    const out = applySignupPreselection(v, {
      preselectedPersona: 'client',
      preselectedMainInterest: 'rent_items',
    });
    expect(out.business.mainInterest).toBe(v.business.mainInterest);
  });

  it('returns the same object when already applied', () => {
    const once = applySignupPreselection(base(), {
      preselectedPersona: 'business',
      preselectedMainInterest: 'rent_items',
    });
    expect(
      applySignupPreselection(once, { preselectedPersona: 'business', preselectedMainInterest: 'rent_items' })
    ).toBe(once);
  });
});

import { describe, expect, it } from 'vitest';
import { presignupStartForIntent, resolveSignupEntry } from './signupEntryRouting';

describe('resolveSignupEntry', () => {
  it('shows the welcome role chooser for Login > Sign up (no params)', () => {
    expect(resolveSignupEntry(undefined)).toEqual({ kind: 'chooser' });
    expect(resolveSignupEntry({ source: 'organic' })).toEqual({ kind: 'chooser' });
  });

  it('opens the legacy details wizard only after Continue with email or phone', () => {
    expect(
      resolveSignupEntry({
        presignup: { role: 'client', activities: [], businessName: '', referralCode: '' },
      })
    ).toEqual({ kind: 'manual' });
  });

  it('starts client and agent nudges/hero CTAs in the identity-last flow', () => {
    expect(resolveSignupEntry({ preselectedPersona: 'client', source: 'nudge' })).toEqual({
      kind: 'presignup',
      role: 'client',
    });
    expect(resolveSignupEntry({ preselectedPersona: 'agent' })).toEqual({
      kind: 'presignup',
      role: 'agent',
    });
  });

  it('starts business entries at activities, or business name when the activity is known', () => {
    expect(resolveSignupEntry({ preselectedPersona: 'business', source: 'hero' })).toEqual({
      kind: 'presignup',
      role: 'business',
    });
    expect(
      resolveSignupEntry({ preselectedPersona: 'business', preselectedRestaurant: true })
    ).toEqual({ kind: 'presignup', role: 'business', activities: ['restaurant'], stage: 'businessName' });
    expect(
      resolveSignupEntry({ preselectedPersona: 'business', preselectedMainInterest: 'rent_items' })
    ).toEqual({ kind: 'presignup', role: 'business', activities: ['rentals'], stage: 'businessName' });
  });
});

describe('presignupStartForIntent', () => {
  it('maps welcome cards like the first-run flow', () => {
    expect(presignupStartForIntent('buy')).toEqual({ kind: 'presignup', role: 'client' });
    expect(presignupStartForIntent('deliver')).toEqual({ kind: 'presignup', role: 'agent' });
    expect(presignupStartForIntent('sell')).toEqual({ kind: 'presignup', role: 'business' });
    expect(presignupStartForIntent('explore')).toBeNull();
  });
});

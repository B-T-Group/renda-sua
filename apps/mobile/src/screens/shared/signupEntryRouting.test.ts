import { describe, expect, it } from 'vitest';
import { presignupStartForIntent, resolveSignupEntry } from './signupEntryRouting';

describe('resolveSignupEntry (account-first)', () => {
  it('shows the welcome role chooser for Login > Sign up (no params)', () => {
    expect(resolveSignupEntry(undefined)).toEqual({ kind: 'chooser' });
    expect(resolveSignupEntry({ source: 'organic' })).toEqual({ kind: 'chooser' });
  });

  it('starts client and agent entries directly at the account step', () => {
    expect(resolveSignupEntry({ preselectedPersona: 'client', source: 'nudge' })).toEqual({
      kind: 'presignup',
      role: 'client',
      stage: 'account',
    });
    expect(resolveSignupEntry({ preselectedPersona: 'agent' })).toEqual({
      kind: 'presignup',
      role: 'agent',
      stage: 'account',
    });
  });

  it('starts business entries directly at the account step, preserving activity hints', () => {
    expect(resolveSignupEntry({ preselectedPersona: 'business', source: 'hero' })).toEqual({
      kind: 'presignup',
      role: 'business',
      stage: 'account',
    });
    expect(
      resolveSignupEntry({ preselectedPersona: 'business', preselectedRestaurant: true })
    ).toEqual({
      kind: 'presignup',
      role: 'business',
      activities: ['restaurant'],
      stage: 'account',
    });
    expect(
      resolveSignupEntry({ preselectedPersona: 'business', preselectedMainInterest: 'rent_items' })
    ).toEqual({
      kind: 'presignup',
      role: 'business',
      activities: ['rentals'],
      stage: 'account',
    });
  });
});

describe('presignupStartForIntent (account-first)', () => {
  it('maps welcome cards directly to the account step', () => {
    expect(presignupStartForIntent('buy')).toEqual({
      kind: 'presignup',
      role: 'client',
      stage: 'account',
    });
    expect(presignupStartForIntent('deliver')).toEqual({
      kind: 'presignup',
      role: 'agent',
      stage: 'account',
    });
    expect(presignupStartForIntent('sell')).toEqual({
      kind: 'presignup',
      role: 'business',
      stage: 'account',
    });
    expect(presignupStartForIntent('restaurant')).toEqual({
      kind: 'presignup',
      role: 'business',
      activities: ['restaurant'],
      stage: 'account',
    });
    expect(presignupStartForIntent('explore')).toBeNull();
  });
});

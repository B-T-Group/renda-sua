import { describe, expect, it } from 'vitest';
import {
  socialSignupBody,
  socialSignupCopy,
  socialSignupNames,
  validateSocialSignup,
} from './socialSignup';

describe('social signup', () => {
  it('prefills provider names and falls back to the full name', () => {
    expect(socialSignupNames({ firstName: 'Amina', lastName: 'Ngo', name: 'Other' })).toEqual({
      firstName: 'Amina',
      lastName: 'Ngo',
    });
    expect(socialSignupNames({ name: '  Amina Marie Ngo ' })).toEqual({
      firstName: 'Amina',
      lastName: 'Marie Ngo',
    });
    expect(socialSignupNames({})).toEqual({ firstName: '', lastName: '' });
  });

  it('requires a first name, a supported country and accepted terms', () => {
    const valid = { firstName: 'Amina', country: 'CM', acceptedTerms: true };
    expect(validateSocialSignup(valid, ['CM', 'GA'])).toBeNull();
    expect(validateSocialSignup({ ...valid, firstName: ' ' }, ['CM'])).toBe('firstName');
    expect(validateSocialSignup({ ...valid, country: 'XX' }, ['CM'])).toBe('country');
    expect(validateSocialSignup({ ...valid, acceptedTerms: false }, ['CM'])).toBe('terms');
  });

  it('provides English and French copy with French punctuation', () => {
    expect(socialSignupCopy('en').title).toBe('New to Rendasua?');
    expect(socialSignupCopy('fr-FR').title).toBe('Nouveau sur Rendasua ?');
    expect(socialSignupBody('amina@example.com', 'en')).toBe('Create your account as amina@example.com');
    expect(socialSignupBody('amina@example.com', 'fr')).toBe('Créer votre compte avec amina@example.com');
    expect(socialSignupBody(undefined, 'fr')).toBe('Créer votre compte');
  });
});

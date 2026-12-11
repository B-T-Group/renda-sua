import { describe, expect, it } from 'vitest';
import {
  formatSavedAccountDate,
  maskedSavedAccountIdentifier,
  savedAccountRole,
} from './savedAccountDisplay';

describe('maskedSavedAccountIdentifier', () => {
  it('masks the email when there is one', () => {
    expect(maskedSavedAccountIdentifier({ email: 'samuel@gmail.com', phone: '+237677001122' })).toBe(
      'sa••••@gmail.com'
    );
  });

  it('falls back to the masked phone for phone-only accounts', () => {
    expect(maskedSavedAccountIdentifier({ email: '', phone: '+237677001122' })).toBe('+2376••••22');
  });

  it('returns an empty string when there is nothing to show', () => {
    expect(maskedSavedAccountIdentifier({ email: '' })).toBe('');
  });

  it('never shows the full identifier', () => {
    const shown = maskedSavedAccountIdentifier({ email: 'joanna@example.com' });
    expect(shown).not.toContain('joanna');
  });
});

describe('savedAccountRole', () => {
  it('maps known personas and ignores unknown ones', () => {
    expect(savedAccountRole('client')).toBe('client');
    expect(savedAccountRole('business')).toBe('business');
    expect(savedAccountRole('agent')).toBe('agent');
    expect(savedAccountRole(undefined)).toBeNull();
  });
});

describe('formatSavedAccountDate', () => {
  it('formats in the app language', () => {
    const ts = Date.UTC(2026, 10, 3, 12);
    expect(formatSavedAccountDate(ts, 'en')).toMatch(/Nov/);
    expect(formatSavedAccountDate(ts, 'fr')).toMatch(/nov/);
  });
});

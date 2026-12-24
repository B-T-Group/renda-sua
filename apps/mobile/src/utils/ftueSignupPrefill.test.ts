import { beforeEach, describe, expect, it } from 'vitest';
import { createDefaultSignupValues } from '../components/signup/wizard/types';
import type { SignupWizardValues } from '../components/signup/wizard/types';
import { STORAGE_KEYS } from '../constants/storageKeys';
import StorageService from '../services/storage/StorageService';
import {
  applyFtueSignupPrefill,
  buildFtueSignupPrefill,
  clearFtueSignupPrefill,
  loadFtueSignupPrefill,
  saveFtueSignupPrefill,
} from './ftueSignupPrefill';

const now = new Date('2026-12-08T15:00:00Z');

function values(personas: SignupWizardValues['personas'], country = 'CA'): SignupWizardValues {
  return { ...createDefaultSignupValues(country), personas };
}

describe('buildFtueSignupPrefill', () => {
  it('keeps the cleaned value with its role', () => {
    expect(buildFtueSignupPrefill('sell', '  Mama  Ngono ', now)).toEqual({
      intent: 'sell',
      kind: 'storeName',
      value: 'Mama Ngono',
      savedAt: '2026-12-08T15:00:00.000Z',
    });
  });

  it('returns null for blank answers or Explore', () => {
    expect(buildFtueSignupPrefill('deliver', '   ', now)).toBeNull();
    expect(buildFtueSignupPrefill('explore', 'x', now)).toBeNull();
  });
});

describe('prefill storage', () => {
  beforeEach(async () => {
    await clearFtueSignupPrefill();
  });

  it('saves, loads and clears', async () => {
    await saveFtueSignupPrefill(buildFtueSignupPrefill('deliver', 'Marie', now));
    expect((await loadFtueSignupPrefill())?.value).toBe('Marie');
    await clearFtueSignupPrefill();
    expect(await loadFtueSignupPrefill()).toBeNull();
  });

  it('saving null (skipped) removes an older answer', async () => {
    await saveFtueSignupPrefill(buildFtueSignupPrefill('sell', 'Old shop', now));
    await saveFtueSignupPrefill(null);
    expect(await loadFtueSignupPrefill()).toBeNull();
  });

  it('ignores malformed stored data', async () => {
    await StorageService.setObject(STORAGE_KEYS.ftueSignupPrefill, { intent: 'sell', kind: 'city', value: 'x' });
    expect(await loadFtueSignupPrefill()).toBeNull();
    await StorageService.setString(STORAGE_KEYS.ftueSignupPrefill, 'not json');
    expect(await loadFtueSignupPrefill()).toBeNull();
  });
});

describe('applyFtueSignupPrefill', () => {
  const opts = { allowCountry: true };

  it('business: fills the business name only when empty', () => {
    const p = buildFtueSignupPrefill('sell', 'Chez Mama Ngono', now);
    expect(applyFtueSignupPrefill(values(['business']), p, opts).business.name).toBe('Chez Mama Ngono');
    const typed = values(['business']);
    typed.business.name = 'Typed';
    expect(applyFtueSignupPrefill(typed, p, opts).business.name).toBe('Typed');
  });

  it('rent out also fills the business name', () => {
    const p = buildFtueSignupPrefill('rent', 'Kofi Rentals', now);
    expect(applyFtueSignupPrefill(values(['business']), p, opts).business.name).toBe('Kofi Rentals');
  });

  it('restaurant also fills the business name', () => {
    const p = buildFtueSignupPrefill('restaurant', 'Chez Amina', now);
    expect(applyFtueSignupPrefill(values(['business']), p, opts).business.name).toBe('Chez Amina');
  });

  it('agent: fills the first name only when empty', () => {
    const p = buildFtueSignupPrefill('deliver', 'Marie', now);
    expect(applyFtueSignupPrefill(values(['agent']), p, opts).contact.firstName).toBe('Marie');
    const typed = values(['agent']);
    typed.contact.firstName = 'Jo';
    expect(applyFtueSignupPrefill(typed, p, opts).contact.firstName).toBe('Jo');
  });

  it('does nothing when the signup role differs', () => {
    const p = buildFtueSignupPrefill('deliver', 'Marie', now);
    const v = values(['business']);
    expect(applyFtueSignupPrefill(v, p, opts)).toBe(v);
  });

  it('shopper city: preselects the matching country on a fresh signup', () => {
    const p = buildFtueSignupPrefill('buy', 'Lomé', now);
    const out = applyFtueSignupPrefill(values(['client'], 'CA'), p, opts);
    expect(out.country).toBe('TG');
    expect(out.contact.phoneCountry).toBe('TG');
    expect(out.storeLocation.country).toBe('TG');
  });

  it('shopper city: keeps the country when a draft chose it, the city is unknown, or not allowed', () => {
    const p = buildFtueSignupPrefill('buy', 'Douala', now);
    const v = values(['client'], 'CA');
    expect(applyFtueSignupPrefill(v, p, { allowCountry: false })).toBe(v);
    expect(applyFtueSignupPrefill(v, buildFtueSignupPrefill('buy', 'Atlantis', now), opts)).toBe(v);
    expect(applyFtueSignupPrefill(v, p, { allowCountry: true, allowedCountries: ['CA'] })).toBe(v);
  });

  it('is a no-op without a prefill', () => {
    const v = values(['client']);
    expect(applyFtueSignupPrefill(v, null, opts)).toBe(v);
  });
});

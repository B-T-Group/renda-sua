import { describe, expect, it } from 'vitest';
import { shouldAutoLinkProfilePhone } from './useAutoLinkProfileMoMoPhone';

const ready = {
  enabled: true,
  profileLoading: false,
  phonesLoading: false,
  savedPhoneCount: 0,
  profilePhone: '+237670000000',
  alreadyTried: false,
};

describe('shouldAutoLinkProfilePhone', () => {
  it('links once when nothing is saved and the profile has a phone', () => {
    expect(shouldAutoLinkProfilePhone(ready)).toBe(true);
  });

  it('waits for data, never replaces a saved number, and tries only once', () => {
    expect(shouldAutoLinkProfilePhone({ ...ready, profileLoading: true })).toBe(false);
    expect(shouldAutoLinkProfilePhone({ ...ready, phonesLoading: true })).toBe(false);
    expect(shouldAutoLinkProfilePhone({ ...ready, savedPhoneCount: 1 })).toBe(false);
    expect(shouldAutoLinkProfilePhone({ ...ready, alreadyTried: true })).toBe(false);
  });

  it('does nothing without a profile phone or when Mobile Money is not needed', () => {
    expect(shouldAutoLinkProfilePhone({ ...ready, profilePhone: '  ' })).toBe(false);
    expect(shouldAutoLinkProfilePhone({ ...ready, profilePhone: null })).toBe(false);
    expect(shouldAutoLinkProfilePhone({ ...ready, enabled: false })).toBe(false);
  });
});

import { describe, expect, it, vi } from 'vitest';
import { authStoreErrorText } from './authStoreErrorText';

const t = vi.fn((key: string, fallback?: string) => {
  const dict: Record<string, string> = {
    'savedAccounts.errors.signInRequired':
      'This account needs a fresh sign-in. Sign in again with your code to continue.',
    'auth.errors.generic': 'Something went wrong.',
  };
  return dict[key] ?? fallback ?? key;
}) as unknown as Parameters<typeof authStoreErrorText>[1];

describe('authStoreErrorText', () => {
  it('returns null for empty errors', () => {
    expect(authStoreErrorText(null, t)).toBeNull();
    expect(authStoreErrorText(undefined, t)).toBeNull();
    expect(authStoreErrorText('', t)).toBeNull();
  });

  it('translates saved-accounts keys instead of showing the raw key', () => {
    expect(authStoreErrorText('savedAccounts.errors.signInRequired', t)).toBe(
      'This account needs a fresh sign-in. Sign in again with your code to continue.'
    );
  });

  it('falls back to a generic message for unknown keys', () => {
    expect(authStoreErrorText('savedAccounts.errors.unknown', t)).toBe('Something went wrong.');
  });

  it('leaves human-readable messages untouched', () => {
    expect(authStoreErrorText('Connection error', t)).toBe('Connection error');
    expect(authStoreErrorText('auth failed. try again', t)).toBe('auth failed. try again');
  });
});

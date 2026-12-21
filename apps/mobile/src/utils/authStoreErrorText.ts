import type { TFunction } from 'i18next';

/**
 * `auth.error` usually holds a human-readable message, but the saved-accounts
 * flows store a translation key (e.g. `savedAccounts.errors.signInRequired`).
 * Translate those keys so screens never render a raw key.
 */
export function authStoreErrorText(
  error: string | null | undefined,
  t: TFunction
): string | null {
  if (!error) return null;
  const trimmed = error.trim();
  if (/^(savedAccounts|auth)\.[A-Za-z0-9_.]+$/.test(trimmed)) {
    return t(trimmed, t('auth.errors.generic', 'Something went wrong.'));
  }
  return error;
}

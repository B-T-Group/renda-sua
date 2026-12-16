import type { SavedAccount, SavedAccountPersona } from '../types/savedAccount';
import { maskEmail, maskPhoneE164 } from './agentProfileDisplay';

/**
 * Masked sign-in identifier for a saved-account card so two accounts with the same
 * name can be told apart: the email when there is one, otherwise the phone.
 */
export function maskedSavedAccountIdentifier(
  account: Pick<SavedAccount, 'email' | 'phone'>
): string {
  const email = account.email?.trim() ?? '';
  if (email.includes('@')) return maskEmail(email);
  const phone = account.phone?.trim() ?? '';
  if (phone) return maskPhoneE164(phone);
  return '';
}

export type SavedAccountRole = 'client' | 'business' | 'agent';

/** Role chip for the card; null when the saved row has no persona. */
export function savedAccountRole(
  persona: SavedAccountPersona | undefined | null
): SavedAccountRole | null {
  if (persona === 'client' || persona === 'business' || persona === 'agent') return persona;
  return null;
}

/** Readable localized date for "last used" past 7 days (e.g. "3 Nov 2026" / "Nov 3, 2026"). */
export function formatSavedAccountDate(ts: number, language: string | undefined): string {
  const locale = language?.toLowerCase().startsWith('fr') ? 'fr-FR' : 'en-US';
  try {
    return new Date(ts).toLocaleDateString(locale, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return new Date(ts).toISOString().slice(0, 10);
  }
}

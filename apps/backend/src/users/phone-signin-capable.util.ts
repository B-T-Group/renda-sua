/**
 * True when the account's current phone can be used for SMS / phone sign-in:
 * it has a phone and that phone is either verified by code or a legacy phone that was on
 * the account before add-phone verification shipped. Mirrors the login lookup in LoginService.
 */
export function isPhoneSigninCapable(
  user: {
    phone_number?: string | null;
    phone_number_verified?: boolean | null;
    phone_signin_legacy?: boolean | null;
  },
  verifiedFlags: { phone_number_verified?: boolean } = {}
): boolean {
  if (!String(user.phone_number || '').trim()) return false;
  return (
    user.phone_number_verified === true ||
    verifiedFlags.phone_number_verified === true ||
    user.phone_signin_legacy === true
  );
}

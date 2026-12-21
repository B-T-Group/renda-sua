import { useEffect, useState } from 'react';
import { getPhoneAvailability } from '../services/publicAuthApi';

const DEBOUNCE_MS = 400;

/**
 * Debounced "is this phone already registered?" check for signup.
 *
 * - Only fires for a non-empty E.164 number (callers pass the result of
 *   `nationalDigitsToE164`, which is null until the number is valid).
 * - Stale responses (input changed / unmounted) are ignored.
 * - Fails open on network errors or 429 so signup is never blocked by the
 *   check; the submit-time check on "Next" remains as a fallback.
 */
export function useSignupPhoneAvailability(phoneE164: string | null | undefined) {
  const [phoneTaken, setPhoneTaken] = useState(false);
  const [checkingPhone, setCheckingPhone] = useState(false);

  useEffect(() => {
    const value = (phoneE164 ?? '').trim();
    let cancelled = false;
    if (!value) {
      setPhoneTaken(false);
      setCheckingPhone(false);
      return;
    }
    // Reset any previous result as soon as the number changes, and delay both
    // the indicator and the network call until the debounce window passes.
    setPhoneTaken(false);
    setCheckingPhone(false);
    const id = setTimeout(() => {
      setCheckingPhone(true);
      void (async () => {
        let taken: boolean;
        try {
          const res = await getPhoneAvailability(value);
          taken = Boolean(res?.taken);
        } catch {
          // Fail open: network errors / 429 must not block signup.
          taken = false;
        }
        if (cancelled) return;
        setPhoneTaken(taken);
        setCheckingPhone(false);
      })();
    }, DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(id);
    };
  }, [phoneE164]);

  return { phoneTaken, checkingPhone };
}

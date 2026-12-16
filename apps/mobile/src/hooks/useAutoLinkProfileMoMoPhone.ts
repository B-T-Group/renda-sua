import { useEffect, useRef } from 'react';
import type { useCheckoutLinkedMoMoPhone } from './useCheckoutLinkedMoMoPhone';

type Linked = ReturnType<typeof useCheckoutLinkedMoMoPhone>;

/** True when checkout can safely pre-select the buyer's profile phone as their Mobile Money number. */
export function shouldAutoLinkProfilePhone(input: {
  enabled: boolean;
  profileLoading: boolean;
  phonesLoading: boolean;
  savedPhoneCount: number;
  profilePhone?: string | null;
  alreadyTried: boolean;
}): boolean {
  return (
    input.enabled &&
    !input.profileLoading &&
    !input.phonesLoading &&
    input.savedPhoneCount === 0 &&
    !!input.profilePhone?.trim() &&
    !input.alreadyTried
  );
}

/**
 * First checkout with no saved Mobile Money number: link the profile phone once,
 * so "Place order" is not blocked behind an extra "Use +237…" tap. The number is
 * shown with a Change button, the payment request still goes only after the buyer
 * taps Place order, and a failed attempt leaves the manual buttons in place.
 */
export function useAutoLinkProfileMoMoPhone(
  linked: Linked,
  options: { enabled: boolean; profileLoading: boolean; profilePhone?: string | null }
): void {
  const tried = useRef(false);
  const { phones, phonesLoading, linkProfilePhone } = linked;
  const { enabled, profileLoading, profilePhone } = options;
  useEffect(() => {
    if (
      !shouldAutoLinkProfilePhone({
        enabled,
        profileLoading,
        phonesLoading,
        savedPhoneCount: phones.length,
        profilePhone,
        alreadyTried: tried.current,
      })
    ) {
      return;
    }
    tried.current = true;
    void linkProfilePhone({ silent: true });
  }, [enabled, linkProfilePhone, phones.length, phonesLoading, profileLoading, profilePhone]);
}

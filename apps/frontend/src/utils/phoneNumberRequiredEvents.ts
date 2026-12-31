export const PHONE_NUMBER_REQUIRED_EVENT = 'rendasua:phone-number-required';

export type PhoneNumberRequiredAction = 'purchase' | 'withdrawal';

const inlineCheckoutHandlers = new Set<() => void>();

/** Checkout pages collect a missing purchase phone inline instead of in a dialog. */
export function registerInlineCheckoutPhone(handler: () => void): () => void {
  inlineCheckoutHandlers.add(handler);
  return () => {
    inlineCheckoutHandlers.delete(handler);
  };
}

export function focusInlineCheckoutPhone(): void {
  Array.from(inlineCheckoutHandlers).forEach((handler) => handler());
}

export function dispatchPhoneNumberRequired(action?: string): void {
  if (typeof window === 'undefined') return;
  if (action !== 'withdrawal' && inlineCheckoutHandlers.size > 0) {
    focusInlineCheckoutPhone();
    return;
  }
  window.dispatchEvent(
    new CustomEvent(PHONE_NUMBER_REQUIRED_EVENT, {
      detail: { action: action === 'withdrawal' ? 'withdrawal' : 'purchase' },
    })
  );
}

export const PHONE_NUMBER_REQUIRED_EVENT = 'rendasua:phone-number-required';

export type PhoneNumberRequiredAction = 'purchase' | 'withdrawal';

export function dispatchPhoneNumberRequired(action?: string): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent(PHONE_NUMBER_REQUIRED_EVENT, {
      detail: { action: action === 'withdrawal' ? 'withdrawal' : 'purchase' },
    })
  );
}

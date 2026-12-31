type Listener = (action: 'purchase' | 'withdrawal') => void;

const listeners = new Set<Listener>();

const inlineCheckoutHandlers = new Set<() => void>();

export function registerInlineCheckoutPhone(handler: () => void): () => void {
  inlineCheckoutHandlers.add(handler);
  return () => {
    inlineCheckoutHandlers.delete(handler);
  };
}

export function emitPhoneNumberRequired(action?: string): void {
  const next = action === 'withdrawal' ? 'withdrawal' : 'purchase';
  if (next === 'purchase' && inlineCheckoutHandlers.size > 0) {
    Array.from(inlineCheckoutHandlers).forEach((handler) => handler());
    return;
  }
  listeners.forEach((listener) => listener(next));
}

export function subscribePhoneNumberRequired(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

let pendingSocialAddPhone = false;
let socialAddPhoneActive = false;
const socialListeners = new Set<() => void>();
const socialActiveListeners = new Set<() => void>();

function setSocialAddPhoneActive(active: boolean): void {
  if (socialAddPhoneActive === active) return;
  socialAddPhoneActive = active;
  socialActiveListeners.forEach((listener) => listener());
}

export function isSocialAddPhonePromptActive(): boolean {
  return socialAddPhoneActive;
}

export function subscribeSocialAddPhonePromptActive(
  listener: () => void
): () => void {
  socialActiveListeners.add(listener);
  return () => {
    socialActiveListeners.delete(listener);
  };
}

export function finishSocialAddPhonePrompt(): void {
  setSocialAddPhoneActive(false);
}

/** Hold back the biometric prompt while the social session is being applied. */
export function prepareSocialAddPhonePrompt(): void {
  setSocialAddPhoneActive(true);
}

export function markSocialAddPhonePrompt(): void {
  pendingSocialAddPhone = true;
  setSocialAddPhoneActive(true);
  socialListeners.forEach((listener) => listener());
}

export function consumeSocialAddPhonePrompt(): boolean {
  const pending = pendingSocialAddPhone;
  pendingSocialAddPhone = false;
  return pending;
}

export function subscribeSocialAddPhonePrompt(
  listener: () => void
): () => void {
  socialListeners.add(listener);
  return () => {
    socialListeners.delete(listener);
  };
}

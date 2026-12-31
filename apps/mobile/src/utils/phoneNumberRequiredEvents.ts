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
const socialListeners = new Set<() => void>();

export function markSocialAddPhonePrompt(): void {
  pendingSocialAddPhone = true;
  socialListeners.forEach((listener) => listener());
}

export function consumeSocialAddPhonePrompt(): boolean {
  const pending = pendingSocialAddPhone;
  pendingSocialAddPhone = false;
  return pending;
}

export function subscribeSocialAddPhonePrompt(listener: () => void): () => void {
  socialListeners.add(listener);
  return () => {
    socialListeners.delete(listener);
  };
}

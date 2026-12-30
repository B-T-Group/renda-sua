type Listener = (action: 'purchase' | 'withdrawal') => void;

const listeners = new Set<Listener>();

export function emitPhoneNumberRequired(action?: string): void {
  const next = action === 'withdrawal' ? 'withdrawal' : 'purchase';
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

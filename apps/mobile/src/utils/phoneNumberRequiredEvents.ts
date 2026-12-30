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

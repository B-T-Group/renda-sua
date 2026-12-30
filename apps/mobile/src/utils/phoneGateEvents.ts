export type PhoneGateTrigger = 'order' | 'listing' | 'delivery';

type Listener = (trigger: PhoneGateTrigger) => void;
const listeners = new Set<Listener>();

export function subscribePhoneGate(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function emitPhoneGateRequired(trigger: PhoneGateTrigger = 'order'): void {
  for (const fn of listeners) {
    try {
      fn(trigger);
    } catch {
      // ignore listener error
    }
  }
}

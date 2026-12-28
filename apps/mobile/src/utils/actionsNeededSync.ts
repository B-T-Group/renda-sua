/** Notifies all useActionsNeeded hook instances to re-apply dismiss filters. */
type Listener = () => void;

const listeners = new Set<Listener>();

export function subscribeActionsNeededRefresh(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function notifyActionsNeededRefresh(): void {
  listeners.forEach((listener) => listener());
}

const payoutReadyListeners = new Set<Listener>();

/** Notifies agent action lists that Stripe confirmed payouts are ready. */
export function subscribeAgentPayoutsReady(listener: Listener): () => void {
  payoutReadyListeners.add(listener);
  return () => {
    payoutReadyListeners.delete(listener);
  };
}

export function notifyAgentPayoutsReady(): void {
  payoutReadyListeners.forEach((listener) => listener());
}

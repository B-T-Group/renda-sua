/** Lets every useAgentFocus() reload after the agent changes focus anywhere. */
type Listener = () => void;
const listeners = new Set<Listener>();

export function onAgentFocusChanged(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function notifyAgentFocusChanged(): void {
  listeners.forEach((listener) => listener());
}

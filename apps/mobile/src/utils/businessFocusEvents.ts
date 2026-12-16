/** Lets every useBusinessFocus() reload after the business changes focus anywhere. */
type Listener = () => void;
const listeners = new Set<Listener>();

export function onBusinessFocusChanged(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function notifyBusinessFocusChanged(): void {
  listeners.forEach((listener) => listener());
}

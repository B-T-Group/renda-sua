export interface PendingBusinessDraft {
  draftId: string;
  name: string;
  userId: string;
}

type Listener = (pending: PendingBusinessDraft | null) => void;

let current: PendingBusinessDraft | null = null;
const listeners = new Set<Listener>();

export function getPendingBusinessDraft(): PendingBusinessDraft | null {
  return current;
}

/** Global so the prompt survives the guest screens unmounting after sign-in. */
export function setPendingBusinessDraft(
  next: PendingBusinessDraft | null
): void {
  current = next;
  Array.from(listeners).forEach((listener) => listener(next));
}

export function subscribePendingBusinessDraft(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function clearPendingBusinessDraft(draftId?: string): void {
  if (draftId && current?.draftId !== draftId) return;
  setPendingBusinessDraft(null);
}

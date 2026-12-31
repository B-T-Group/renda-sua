export interface SocialSignInTransition {
  active: boolean;
  id: number;
  retry: (() => void) | null;
  abandon: (() => void) | null;
}

let sequence = 0;
let state: SocialSignInTransition = {
  active: false,
  id: 0,
  retry: null,
  abandon: null,
};
const listeners = new Set<() => void>();

function publish(next: SocialSignInTransition) {
  state = next;
  listeners.forEach((listener) => listener());
}

export const socialSignInTransition = {
  getSnapshot: () => state,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  begin(retry: () => void, abandon?: () => void): number {
    const id = ++sequence;
    publish({ active: true, id, retry, abandon: abandon ?? null });
    return id;
  },
  end(id?: number) {
    if (!state.active || (id !== undefined && id !== state.id)) return;
    publish({ active: false, id: state.id, retry: null, abandon: null });
  },
  abandon(retry = false) {
    const previous = state;
    if (!previous.active) return;
    previous.abandon?.();
    publish({ active: false, id: previous.id, retry: null, abandon: null });
    if (retry) previous.retry?.();
  },
  isCurrent(id: number | null): boolean {
    return id !== null && state.active && state.id === id;
  },
};

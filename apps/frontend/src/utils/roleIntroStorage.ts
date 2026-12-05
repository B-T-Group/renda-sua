/**
 * Role intro (3 slides shown once per role on this browser). Local only:
 * `pending` is set after a new signup is verified, or after an existing user adds a role.
 * `seen` records each role whose intro was finished or skipped.
 */
export type RoleIntroPersona = 'agent' | 'business' | 'client';

const KEY = 'rendasua.roleIntro.v1';

type State = {
  pending: RoleIntroPersona | null;
  seen: Partial<Record<RoleIntroPersona, string>>;
};

const EMPTY: State = { pending: null, seen: {} };

type Listener = () => void;
const listeners = new Set<Listener>();

/** Notify the in-app gate when a role intro is queued (e.g. after adding a role). */
export function subscribeRoleIntro(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notify(): void {
  listeners.forEach((fn) => fn());
}


function read(): State {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...EMPTY, seen: {} };
    const parsed = JSON.parse(raw) as Partial<State>;
    return { pending: parsed.pending ?? null, seen: parsed.seen ?? {} };
  } catch {
    return { ...EMPTY, seen: {} };
  }
}

function write(state: State): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // private mode / quota: the intro simply does not show
  }
}

/** Queue the intro for a role just signed up for or just added. No-op if already seen. */
export function queueRoleIntro(persona: RoleIntroPersona): void {
  const state = read();
  if (state.seen[persona]) return;
  write({ ...state, pending: persona });
  notify();
}

/** The role whose intro should show now, or null. */
export function pendingRoleIntro(): RoleIntroPersona | null {
  const state = read();
  if (!state.pending || state.seen[state.pending]) return null;
  return state.pending;
}

/** True once this role's intro was finished or skipped on this browser (before or after signup). */
export function hasSeenRoleIntro(persona: RoleIntroPersona): boolean {
  return Boolean(read().seen[persona]);
}

export function markRoleIntroSeen(persona: RoleIntroPersona): void {
  const state = read();
  write({
    pending: state.pending === persona ? null : state.pending,
    seen: { ...state.seen, [persona]: new Date().toISOString() },
  });
  notify();
}

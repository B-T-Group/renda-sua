/**
 * Role intro (3 slides shown once after signing up as a role). Local to this browser:
 * `pending` is set right after a new account is verified, `seen` records each role's intro.
 */
export type RoleIntroPersona = 'agent' | 'business' | 'client';

const KEY = 'rendasua.roleIntro.v1';

type State = {
  pending: RoleIntroPersona | null;
  seen: Partial<Record<RoleIntroPersona, string>>;
};

const EMPTY: State = { pending: null, seen: {} };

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

/** Call once a brand-new account is verified. */
export function queueRoleIntro(persona: RoleIntroPersona): void {
  const state = read();
  if (state.seen[persona]) return;
  write({ ...state, pending: persona });
}

/** The role whose intro should show now, or null. */
export function pendingRoleIntro(): RoleIntroPersona | null {
  const state = read();
  if (!state.pending || state.seen[state.pending]) return null;
  return state.pending;
}

export function markRoleIntroSeen(persona: RoleIntroPersona): void {
  const state = read();
  write({
    pending: state.pending === persona ? null : state.pending,
    seen: { ...state.seen, [persona]: new Date().toISOString() },
  });
}

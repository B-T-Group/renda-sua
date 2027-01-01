import { useSyncExternalStore } from 'react';

export type WebSocialSignIn = {
  active: boolean;
  flowId: number;
  error: boolean;
  showedError: boolean;
};

let state: WebSocialSignIn | null = null;
let flowId = 0;
const listeners = new Set<() => void>();

function detectInitial(): WebSocialSignIn {
  const base = { active: false, flowId: 0, error: false, showedError: false };
  if (typeof window === 'undefined') return base;
  const path = window.location.pathname.replace(/[/]+$/, '');
  const query = new URLSearchParams(window.location.search);
  if (path === '/auth/social-result') {
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const status = hash.get('status');
    if (status === 'signed_in') {
      return { ...base, active: hash.get('promptAddPhone') !== '1' };
    }
    if (status) {
      const interactive = [
        'link_required',
        'finish_required',
        'add_business',
        'confirm_required',
        'email_mismatch',
      ];
      return interactive.includes(status) ? base : { ...base, error: true };
    }
    try {
      const saved = JSON.parse(
        sessionStorage.getItem('rs_social_result_flow') || 'null'
      );
      if (saved && Date.now() - saved.at <= 10 * 60 * 1000) {
        if (saved.completed && !saved.needsPhone)
          return { ...base, active: true };
        return base;
      }
    } catch {
      // The result page handles unavailable storage.
    }
    return base;
  }
  if (path === '/app' && query.has('state')) {
    if (query.has('error')) return { ...base, error: true };
    if (query.has('code')) return { ...base, active: true };
  }
  return base;
}

function getSnapshot(): WebSocialSignIn {
  if (!state) state = detectInitial();
  return state;
}

function publish(next: Partial<WebSocialSignIn>) {
  state = { ...getSnapshot(), ...next };
  listeners.forEach((l) => l());
}

export const webSocialSignIn = {
  getSnapshot,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  begin() {
    flowId++;
    publish({ active: true, flowId, error: false, showedError: false });
  },
  end() {
    if (getSnapshot().active) publish({ active: false });
  },
  fail() {
    publish({ active: false, error: true });
  },
  clearError() {
    if (getSnapshot().error) publish({ error: false });
  },
  markErrorShown() {
    if (!getSnapshot().showedError) publish({ showedError: true });
  },
  resetForTests() {
    state = null;
  },
};

export function useWebSocialSignIn() {
  return useSyncExternalStore(
    webSocialSignIn.subscribe,
    webSocialSignIn.getSnapshot,
    webSocialSignIn.getSnapshot
  );
}

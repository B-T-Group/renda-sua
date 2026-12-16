import { useSyncExternalStore } from 'react';

/**
 * When the agent earn choice or tutorial is on screen, app chrome (tab bar,
 * assistant launcher, env badge, status bar) must hide so the Continue / Next /
 * Skip actions stay tappable above the safe area.
 */
let covering = false;
const listeners = new Set<() => void>();

export function setAgentEarnFlowCovering(next: boolean): void {
  if (covering === next) return;
  covering = next;
  listeners.forEach((listener) => listener());
}

export function subscribeAgentEarnFlowCovering(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getAgentEarnFlowCovering(): boolean {
  return covering;
}

export function useAgentEarnFlowCovering(): boolean {
  return useSyncExternalStore(
    subscribeAgentEarnFlowCovering,
    getAgentEarnFlowCovering,
    () => false
  );
}

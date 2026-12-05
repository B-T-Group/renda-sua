import { useSyncExternalStore } from 'react';

/**
 * When the agent earn choice or tutorial is on screen, hide tab bar, header,
 * footer, and floating widgets so Continue / Next / Skip stay clear of chrome
 * and the safe-area inset.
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

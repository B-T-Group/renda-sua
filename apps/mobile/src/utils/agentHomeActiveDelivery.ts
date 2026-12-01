const AGENT_SETUP_KINDS = new Set(['setup_payouts', 'id_verification']);

/**
 * Home already lists Active Orders and (when delivery is on) the activation
 * checklist — hide duplicate rows from the needs-you list.
 */
export function filterAgentHomeActionsNeeded<T extends { kind: string }>(
  items: T[],
  activeOrdersSectionShown: boolean,
  activationChecklistShown = false
): T[] {
  return items.filter((item) => {
    if (activeOrdersSectionShown && item.kind === 'active_orders') return false;
    if (activationChecklistShown && AGENT_SETUP_KINDS.has(item.kind)) return false;
    return true;
  });
}

/** Drop the Now hero card when Home already shows Active Orders. */
export function shouldHideAgentNowHero(activeOrderCount: number): boolean {
  return activeOrderCount > 0;
}

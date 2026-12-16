export const AGENT_FOCUS_VALUES = ['delivery', 'commercial', 'both'] as const;

export type AgentFocus = (typeof AGENT_FOCUS_VALUES)[number];

export function normalizeAgentFocus(value: unknown): AgentFocus {
  const raw = String(value ?? '')
    .trim()
    .toLowerCase();
  if (raw === 'delivery' || raw === 'commercial' || raw === 'both') {
    return raw;
  }
  return 'both';
}

export function showsDeliveryChrome(focus: unknown): boolean {
  const f = normalizeAgentFocus(focus);
  return f === 'delivery' || f === 'both';
}

export function showsCommercialChrome(focus: unknown): boolean {
  const f = normalizeAgentFocus(focus);
  return f === 'commercial' || f === 'both';
}

/**
 * Timestamp for agents.focus_confirmed_at when the agent explicitly chose a
 * focus; null when the value is missing or invalid (column default applies,
 * and the app asks once on Home).
 */
export function explicitFocusConfirmedAt(
  raw: unknown,
  now: Date = new Date()
): string | null {
  return raw === 'delivery' || raw === 'commercial' || raw === 'both'
    ? now.toISOString()
    : null;
}

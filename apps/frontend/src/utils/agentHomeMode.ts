import { normalizeAgentFocus, type AgentFocus } from './agentFocus';
import { formatMoney } from './money';

export type AgentHomeMode = 'deliveries' | 'prospecting' | 'both';
export type AgentBothTab = 'deliveries' | 'businesses';
export type AgentTutorialTrack = 'delivery' | 'commercial';

/** Which Home the agent sees for a focus. */
export function agentHomeMode(
  focus: AgentFocus | null | undefined
): AgentHomeMode {
  const f = normalizeAgentFocus(focus);
  if (f === 'delivery') return 'deliveries';
  if (f === 'commercial') return 'prospecting';
  return 'both';
}

/**
 * Show the one-time choice only when the API explicitly says the focus was never
 * confirmed. A missing field (older API) never triggers it.
 */
export function needsEarnChoice(
  agent: { focus_confirmed_at?: string | null } | null | undefined
): boolean {
  return Boolean(agent) && agent?.focus_confirmed_at === null;
}

export function tutorialTracksFor(focus: AgentFocus): AgentTutorialTrack[] {
  if (focus === 'delivery') return ['delivery'];
  if (focus === 'commercial') return ['commercial'];
  return ['delivery', 'commercial'];
}

/** Prospecting-only agents lose Active Orders, unless they still hold an active order. */
export function showsActiveOrdersNav(
  focus: AgentFocus | null | undefined,
  activeOrderCount: number
): boolean {
  return normalizeAgentFocus(focus) !== 'commercial' || activeOrderCount > 0;
}

/** House money format for agent earn and business Home screens; see utils/money (`12,000 FCFA` / `12 000 FCFA`). */
export function earnMoney(
  amount: number,
  currency: string,
  language: string
): string {
  return formatMoney(amount, currency, language);
}

const SEEN_PREFIX = 'agent_earn_tutorial_seen_v1';

function seenKey(userId: string, track: AgentTutorialTrack): string {
  return `${SEEN_PREFIX}:${userId}:${track}`;
}

function storage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

/** Tracks the agent has not seen yet on this browser. */
export function unseenTutorialTracks(
  userId: string,
  tracks: AgentTutorialTrack[]
): AgentTutorialTrack[] {
  const store = storage();
  if (!store) return tracks;
  return tracks.filter(
    (track) => store.getItem(seenKey(userId, track)) !== '1'
  );
}

export function markTutorialSeen(
  userId: string,
  tracks: AgentTutorialTrack[]
): void {
  const store = storage();
  if (!store) return;
  tracks.forEach((track) => store.setItem(seenKey(userId, track), '1'));
}

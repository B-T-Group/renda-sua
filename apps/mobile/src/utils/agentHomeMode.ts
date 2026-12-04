import type { AgentFocus } from '../types/agentFocus';
import { normalizeAgentFocus } from '../types/agentFocus';
import type {
  EarningItem,
  MerchantReferralStructure,
  PayBoardSummary,
  PaySourceKind,
} from '../types/agentPayBoard';
import type { ReferredBusinessFollowUp } from '../types/referredBusiness';

/** Which Home the agent sees: one view per focus; "both" gets two tabs. */
export type AgentHomeMode = 'delivery' | 'commercial' | 'both';
export type AgentBothTab = 'deliveries' | 'businesses';
export type AgentTutorialTrack = 'delivery' | 'commercial';

export function agentHomeMode(
  focus: AgentFocus | null | undefined
): AgentHomeMode {
  return normalizeAgentFocus(focus);
}

/**
 * Ask "How do you want to earn?" only when the API says the focus was never
 * confirmed (explicit null). A missing field (older API) never triggers it.
 */
export function needsEarnChoice(
  agent: { focus_confirmed_at?: string | null } | null | undefined
): boolean {
  return !!agent && agent.focus_confirmed_at === null;
}

/** Tutorial tracks to show after a pick: "both" walks through deliveries, then prospecting. */
export function tutorialTracksFor(focus: AgentFocus): AgentTutorialTrack[] {
  if (focus === 'delivery') return ['delivery'];
  if (focus === 'commercial') return ['commercial'];
  return ['delivery', 'commercial'];
}

/** Prospecting-only agents drop Available/Active, unless deliveries are still in progress. */
export function showsDeliveryTabs(
  focus: AgentFocus | null | undefined,
  activeOrderCount: number
): boolean {
  return normalizeAgentFocus(focus) !== 'commercial' || activeOrderCount > 0;
}

export function showsBusinessesTab(
  focus: AgentFocus | null | undefined
): boolean {
  return normalizeAgentFocus(focus) === 'commercial';
}

const REFERRAL_SOURCES: PaySourceKind[] = [
  'merchant_referral',
  'sale_percent',
  'portfolio_commission',
];

/** Earned and pending money from bringing in businesses (bonus, 1% share, portfolio). */
export function referralEarnings(summary: PayBoardSummary | null | undefined): {
  earned: number;
  pending: number;
  currency: string | null;
} {
  const rows = (summary?.sources ?? []).filter((s) =>
    REFERRAL_SOURCES.includes(s.kind)
  );
  return {
    earned: rows.reduce((sum, s) => sum + (s.earnedAmount || 0), 0),
    pending: rows.reduce((sum, s) => sum + (s.pendingAmount || 0), 0),
    currency: summary?.currency ?? null,
  };
}

function isMerchant(
  structure: EarningItem['structure']
): structure is MerchantReferralStructure {
  return structure?.type === 'merchant_referral';
}

/** Per business: credited 1% share plus the onboarding bonus once paid. */
export function earningsByBusiness(
  items: EarningItem[] | null | undefined
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const item of items ?? []) {
    if (!isMerchant(item.structure)) continue;
    const s = item.structure;
    const bonus =
      s.onboarding?.status === 'paid' ? s.onboarding.paidAmount ?? 0 : 0;
    out[s.businessId] =
      (out[s.businessId] ?? 0) + (s.salePercentEarned || 0) + bonus;
  }
  return out;
}

export type BusinessRowState = 'active' | 'setting_up';

export interface ProspectBusinessRow {
  id: string;
  name: string;
  state: BusinessRowState;
  itemsApproved: number;
  /** Approved items still needed for the onboarding bonus (0 when met). */
  itemsMissing: number;
  earned: number;
}

/** Rows for the prospecting Home list, newest first. */
export function prospectBusinessRows(
  businesses: ReferredBusinessFollowUp[],
  earned: Record<string, number>
): ProspectBusinessRow[] {
  return [...businesses]
    .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))
    .map((b) => {
      const minItems = b.commission?.requirements?.minItems ?? 0;
      return {
        id: b.businessId,
        name: b.businessName,
        state: b.followUpStatus === 'active' ? 'active' : 'setting_up',
        itemsApproved: b.itemsApproved ?? 0,
        itemsMissing: Math.max(0, minItems - (b.itemsApproved ?? 0)),
        earned: earned[b.businessId] ?? 0,
      };
    });
}

/** House money format for agent earn screens: "7 500 FCFA" (FCFA after the amount), "$25.00", "25,00 $". */
export function earnMoney(
  amount: number | null | undefined,
  currency: string | null | undefined,
  language: string
): string {
  const code = (currency || 'XAF').toUpperCase();
  const value = Number.isFinite(amount as number) ? (amount as number) : 0;
  if (code === 'XAF' || code === 'XOF' || code === 'FCFA') {
    const grouped = String(Math.abs(Math.round(value))).replace(
      /\B(?=(\d{3})+(?!\d))/g,
      '\u00A0'
    );
    return `${value < 0 ? '-' : ''}${grouped}\u00A0FCFA`;
  }
  const fr = language.startsWith('fr');
  const digits = value.toFixed(2);
  if (code === 'CAD' || code === 'USD')
    return fr ? `${digits.replace('.', ',')}\u00A0$` : `$${digits}`;
  return `${fr ? digits.replace('.', ',') : digits}\u00A0${code}`;
}

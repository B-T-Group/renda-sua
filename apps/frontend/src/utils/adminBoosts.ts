/**
 * Admin boost review queue: pure helpers (filters, actions, labels).
 * Backend: apps/backend/src/business-boosts/admin-business-boosts.controller.ts
 */

import { isBoostBudgetExhausted } from './businessBoosts';

export type AdminBoostStatus =
  | 'paid'
  | 'in_review'
  | 'submitted'
  | 'in_meta_review'
  | 'active'
  | 'paused'
  | 'completed'
  | string;

export type AdminBoostQueueItem = {
  id: string;
  status: AdminBoostStatus;
  business_id: string;
  business_location_id: string | null;
  package_id: string;
  currency: string;
  ad_budget_amount: number | string;
  fee_amount: number | string;
  total_amount: number | string;
  meta_spend_cad: number | string | null;
  meta_spend_to_date_cad: number | string | null;
  paid_at: string | null;
  approved_at: string | null;
  submitted_at: string | null;
  paused_at?: string | null;
  paused_by?: 'business' | 'superuser' | 'system' | null;
  completed_at?: string | null;
  meta_effective_status: string | null;
  rejection_reason: string | null;
  ops_notes: string | null;
  meta_campaign_id: string | null;
  updated_at: string;
  business?: { name: string | null } | null;
  business_location?: { name: string | null } | null;
};

export type AdminBoostQueueResponse = {
  success: boolean;
  data: AdminBoostQueueItem[];
  meta_client?: 'graph' | 'stub' | string;
};

export type AdminBoostFilter = 'all' | 'review' | 'meta' | 'active' | 'paused' | 'completed';
export const ADMIN_BOOST_FILTERS: readonly AdminBoostFilter[] = ['all', 'review', 'meta', 'active', 'paused', 'completed'];

export type AdminBoostAction = 'approve' | 'reject' | 'activate' | 'pause' | 'resume';

/** Statuses each filter tab shows. `paid` is the short step before ops review starts. */
export function adminBoostMatchesFilter(status: string, filter: AdminBoostFilter): boolean {
  switch (filter) {
    case 'review':
      return status === 'paid' || status === 'in_review';
    case 'meta':
      return status === 'submitted' || status === 'in_meta_review';
    case 'active':
      return status === 'active';
    case 'paused':
      return status === 'paused';
    case 'completed':
      return status === 'completed';
    default:
      return status !== 'completed';
  }
}

export function adminBoostFilterCounts(
  items: ReadonlyArray<{ status: string }>,
  completedCount?: number | null
): Record<AdminBoostFilter, number | null> {
  const counts = {
    all: 0,
    review: 0,
    meta: 0,
    active: 0,
    paused: 0,
    completed: completedCount ?? null,
  } as Record<AdminBoostFilter, number | null>;
  for (const f of ADMIN_BOOST_FILTERS) {
    if (f === 'completed') {
      counts.completed = completedCount !== undefined ? completedCount : items.filter((i) => i.status === 'completed').length;
    } else {
      counts[f] = items.filter((i) => adminBoostMatchesFilter(i.status, f)).length;
    }
  }
  return counts;
}

export function isMetaPaused(effective: string | null | undefined): boolean {
  return (effective ?? '').toUpperCase() === 'PAUSED';
}

/**
 * Actions the backend accepts for a boost:
 * - approve / reject from `in_review` (approve now auto-starts on Meta and moves to `in_meta_review`)
 * - legacy activate ONLY for `submitted` rows approved before auto-start
 * - pause for `in_meta_review` or `active` while budget remains
 * - resume for `paused` while budget remains
 */
export function adminBoostActions(
  item: Pick<AdminBoostQueueItem, 'status' | 'meta_effective_status' | 'meta_spend_cad' | 'meta_spend_to_date_cad'>
): AdminBoostAction[] {
  if (item.status === 'in_review') return ['approve', 'reject'];
  if (item.status === 'submitted') return ['activate'];
  const exhausted = isBoostBudgetExhausted(item.meta_spend_cad, item.meta_spend_to_date_cad);
  if (item.status === 'in_meta_review' || item.status === 'active') return exhausted ? [] : ['pause'];
  if (item.status === 'paused') return exhausted ? [] : ['resume'];
  return [];
}

/** Statuses that have a Meta ad or stats worth inspecting from /admin/boosts. */
export function adminBoostCanViewStats(status: string): boolean {
  return (
    status === 'submitted' ||
    status === 'in_meta_review' ||
    status === 'active' ||
    status === 'paused' ||
    status === 'completed'
  );
}

/** Seeded package names; unknown ids fall back to the raw id. */
export const ADMIN_BOOST_PACKAGE_NAMES: Record<string, { en: string; fr: string }> = {
  boost_3d: { en: 'Starter · est. 3 days', fr: 'Découverte · env. 3 jours' },
  boost_7d: { en: 'Standard · est. 7 days', fr: 'Standard · env. 7 jours' },
  boost_14d: { en: 'Max · est. 14 days', fr: 'Max · env. 14 jours' },
};

export function adminBoostPackageName(packageId: string, language = 'en'): string {
  const p = ADMIN_BOOST_PACKAGE_NAMES[packageId];
  if (!p) return packageId;
  return language.startsWith('fr') ? p.fr : p.en;
}

/** Percent of the fixed CAD Meta budget spent so far (0–100, rounded). */
export function adminBoostSpendPercent(
  spent: number | string | null | undefined,
  budget: number | string | null | undefined
): number | null {
  const b = Number(budget);
  if (!Number.isFinite(b) || b <= 0) return null;
  const s = Number(spent);
  const v = Number.isFinite(s) ? s : 0;
  return Math.max(0, Math.min(100, Math.round((v / b) * 100)));
}

export function formatAdminBoostDate(iso: string | null | undefined, language = 'en'): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(language.startsWith('fr') ? 'fr-CA' : 'en-CA', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Backend reject reason: 3–1000 chars after trimming. Approve notes: up to 2000. */
export const REJECT_REASON_MIN = 3;
export const REJECT_REASON_MAX = 1000;
export const APPROVE_NOTES_MAX = 2000;

export function isValidRejectReason(reason: string): boolean {
  const n = reason.trim().length;
  return n >= REJECT_REASON_MIN && n <= REJECT_REASON_MAX;
}

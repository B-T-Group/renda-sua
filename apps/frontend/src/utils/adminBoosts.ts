/**
 * Admin boost review queue: pure helpers (filters, actions, labels).
 * Backend: apps/backend/src/business-boosts/admin-business-boosts.controller.ts
 */

export type AdminBoostStatus = 'paid' | 'in_review' | 'submitted' | 'in_meta_review' | 'active' | string;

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

export type AdminBoostFilter = 'all' | 'review' | 'meta' | 'active';
export const ADMIN_BOOST_FILTERS: readonly AdminBoostFilter[] = ['all', 'review', 'meta', 'active'];

export type AdminBoostAction = 'approve' | 'reject' | 'activate' | 'pause';

/** Statuses each filter tab shows. `paid` is the short step before ops review starts. */
export function adminBoostMatchesFilter(status: string, filter: AdminBoostFilter): boolean {
  switch (filter) {
    case 'review':
      return status === 'paid' || status === 'in_review';
    case 'meta':
      return status === 'submitted' || status === 'in_meta_review';
    case 'active':
      return status === 'active';
    default:
      return true;
  }
}

export function adminBoostFilterCounts(items: ReadonlyArray<{ status: string }>): Record<AdminBoostFilter, number> {
  const counts = { all: 0, review: 0, meta: 0, active: 0 } as Record<AdminBoostFilter, number>;
  for (const f of ADMIN_BOOST_FILTERS) counts[f] = items.filter((i) => adminBoostMatchesFilter(i.status, f)).length;
  return counts;
}

export function isMetaPaused(effective: string | null | undefined): boolean {
  return (effective ?? '').toUpperCase() === 'PAUSED';
}

/**
 * Actions the backend accepts for a boost:
 * approve / reject only from `in_review`; activate only from `submitted`
 * (`in_meta_review` means activation already happened and Meta is reviewing);
 * pause for `active` while Meta has not already paused the campaign.
 */
export function adminBoostActions(item: Pick<AdminBoostQueueItem, 'status' | 'meta_effective_status'>): AdminBoostAction[] {
  if (item.status === 'in_review') return ['approve', 'reject'];
  if (item.status === 'submitted') return ['activate'];
  if (item.status === 'active') return isMetaPaused(item.meta_effective_status) ? [] : ['pause'];
  return [];
}

/** Seeded package names; unknown ids fall back to the raw id. */
export const ADMIN_BOOST_PACKAGE_NAMES: Record<string, { en: string; fr: string }> = {
  boost_3d: { en: 'Starter, 3 days', fr: 'Découverte, 3 jours' },
  boost_7d: { en: 'Standard, 7 days', fr: 'Standard, 7 jours' },
  boost_14d: { en: 'Max, 14 days', fr: 'Max, 14 jours' },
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

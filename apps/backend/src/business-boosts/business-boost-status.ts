/**
 * Boost lifecycle (Samuel, 2026-12-16):
 * draft → pending_payment → paid → in_review (ops) → submitted (PAUSED objects on Meta)
 * → in_meta_review → active → completed, or rejected / refunded / cancelled.
 *
 * Every status change goes through {@link assertBoostTransition} and an atomic
 * "update where status in (allowed from)" so two workers can't both move one boost.
 */
export const BUSINESS_BOOST_STATUSES = [
  'draft',
  'pending_payment',
  'paid',
  'in_review',
  'submitted',
  'in_meta_review',
  'active',
  'completed',
  'rejected',
  'refunded',
  'cancelled',
] as const;

export type BusinessBoostStatus = (typeof BUSINESS_BOOST_STATUSES)[number];

export const BUSINESS_BOOST_TRANSITIONS: Readonly<
  Record<BusinessBoostStatus, readonly BusinessBoostStatus[]>
> = {
  draft: ['pending_payment', 'cancelled'],
  // Payment failed or abandoned → back to draft so the business can retry.
  pending_payment: ['paid', 'draft', 'cancelled'],
  // Paid boosts always get an ops look before anything goes to Meta.
  paid: ['in_review', 'refunded'],
  // Ops approve (→ submitted once Meta objects exist, PAUSED) or reject (→ rejected, then refunded).
  in_review: ['submitted', 'rejected'],
  submitted: ['in_meta_review', 'rejected', 'in_review'],
  in_meta_review: ['active', 'rejected'],
  active: ['completed', 'rejected'],
  // Unspent budget: refund to wallet, or extend the run (back to active).
  completed: ['refunded', 'active'],
  rejected: ['refunded', 'in_review'],
  refunded: [],
  cancelled: [],
};

/** Statuses where the boost may have (or is about to have) objects on Meta. */
export const BUSINESS_BOOST_LIVE_STATUSES: readonly BusinessBoostStatus[] = [
  'submitted',
  'in_meta_review',
  'active',
];

/** Statuses polled by the review-status and insights jobs (partial index idx_business_boosts_live_status). */
export const BUSINESS_BOOST_SYNC_STATUSES: readonly BusinessBoostStatus[] = [
  'in_meta_review',
  'active',
];

export function isBusinessBoostStatus(value: unknown): value is BusinessBoostStatus {
  return typeof value === 'string' && (BUSINESS_BOOST_STATUSES as readonly string[]).includes(value);
}

export function canTransitionBoost(from: BusinessBoostStatus, to: BusinessBoostStatus): boolean {
  return BUSINESS_BOOST_TRANSITIONS[from]?.includes(to) ?? false;
}

/** Statuses a boost may be in to move to `to` (used as the atomic update guard). */
export function boostStatusesThatCanReach(to: BusinessBoostStatus): BusinessBoostStatus[] {
  return BUSINESS_BOOST_STATUSES.filter((from) => canTransitionBoost(from, to));
}

export class InvalidBoostTransitionError extends Error {
  constructor(readonly from: string, readonly to: string) {
    super(`Boost cannot move from ${from} to ${to}`);
    this.name = 'InvalidBoostTransitionError';
  }
}

export function assertBoostTransition(from: BusinessBoostStatus, to: BusinessBoostStatus): void {
  if (!canTransitionBoost(from, to)) throw new InvalidBoostTransitionError(from, to);
}

/** Timestamp column stamped when a boost enters a status. */
export const BUSINESS_BOOST_STATUS_TIMESTAMP: Partial<Record<BusinessBoostStatus, string>> = {
  paid: 'paid_at',
  in_review: undefined,
  submitted: 'submitted_at',
  in_meta_review: 'meta_review_started_at',
  active: 'activated_at',
  completed: 'completed_at',
  rejected: 'rejected_at',
  refunded: 'refunded_at',
  cancelled: 'cancelled_at',
};

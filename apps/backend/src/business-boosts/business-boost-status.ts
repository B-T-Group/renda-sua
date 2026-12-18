/**
 * Boost lifecycle (Samuel, 2026-12-16):
 * draft → pending_payment → paid → in_review (ops) → in_meta_review (objects ACTIVE on Meta,
 * Meta reviews then starts delivery by itself) → active ⇄ paused → completed, or
 * rejected / refunded / cancelled. "submitted" is legacy (PAUSED objects waiting for the old ops
 * Activate step); only POST /admin/business-boosts/:id/activate still moves it on.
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
  'paused',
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
  // Ops approve creates the Meta objects and starts them (→ in_meta_review) or rejects (→ rejected, then refunded).
  // → submitted is legacy and no longer written.
  in_review: ['submitted', 'in_meta_review', 'rejected'],
  submitted: ['in_meta_review', 'rejected', 'in_review'],
  // Business / superuser may pause while Meta is still reviewing.
  in_meta_review: ['active', 'paused', 'rejected'],
  active: ['paused', 'completed', 'rejected'],
  // Paused by the business or a superuser; ends only when the budget is spent, or Meta disapproves.
  paused: ['active', 'completed', 'rejected'],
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
  'paused',
];

/** Statuses a boost can be paused from (business, superuser on its behalf, or ops). */
export const BUSINESS_BOOST_PAUSABLE_STATUSES: readonly BusinessBoostStatus[] = [
  'in_meta_review',
  'active',
];

export const BUSINESS_BOOST_PAUSED_BY = ['business', 'superuser', 'system'] as const;
export type BusinessBoostPausedBy = (typeof BUSINESS_BOOST_PAUSED_BY)[number];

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

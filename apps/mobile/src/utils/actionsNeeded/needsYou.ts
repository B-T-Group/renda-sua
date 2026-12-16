import type { ActionPriority } from '@/types/actions';

export type NeedsYouKindPolicy = {
  /** Shown in the home "needs you" list. */
  inList: boolean;
  /** Cannot be dismissed; always stays until resolved. */
  blocking: boolean;
};

const PRIORITY_RANK: Record<ActionPriority, number> = {
  critical: 0,
  high: 1,
  normal: 2,
};

/**
 * Home "needs you" policy by action kind.
 * Status-only kinds stay in the live orders strip / carousel, not this list.
 */
const KIND_POLICY: Record<string, NeedsYouKindPolicy> = {
  // Blocking obligations
  setup_payouts: { inList: true, blocking: true },
  id_verification: { inList: true, blocking: true },
  rental_payment_due: { inList: true, blocking: true },
  rentals_payment_due: { inList: true, blocking: true },
  orders_pending_payment: { inList: true, blocking: true },
  cash_reconciliation: { inList: true, blocking: true },
  order_alerts: { inList: true, blocking: true },

  // Dismissable obligations
  item_rejected: { inList: true, blocking: false },
  rental_rejected: { inList: true, blocking: false },
  item_proposal_pending: { inList: true, blocking: false },
  rental_proposal_pending: { inList: true, blocking: false },
  ai_image_cleanup_ready: { inList: true, blocking: false },
  ai_image_cleanup_applied: { inList: true, blocking: false },
  location_transfer_pending: { inList: true, blocking: false },
  failed_deliveries: { inList: true, blocking: false },
  payment_plan_pending: { inList: true, blocking: false },
  rental_pin_ready: { inList: true, blocking: false },
  rentals_pin_ready: { inList: true, blocking: false },
  rental_request_available: { inList: true, blocking: false },
  rentals_request_available: { inList: true, blocking: false },
  rental_action_needed: { inList: true, blocking: false },
  rentals_action_needed: { inList: true, blocking: false },

  // Status updates — live strip / carousel owns these
  active_delivery: { inList: false, blocking: false },
  active_orders: { inList: false, blocking: false },
  open_deliveries: { inList: false, blocking: false },
  orders_awaiting_confirmation: { inList: false, blocking: false },
  orders_pending: { inList: false, blocking: false },
};

const DEFAULT_POLICY: NeedsYouKindPolicy = { inList: true, blocking: false };

export function needsYouPolicy(kind: string): NeedsYouKindPolicy {
  return KIND_POLICY[kind] ?? DEFAULT_POLICY;
}

export function isNeedsYouBlocking(kind: string): boolean {
  return needsYouPolicy(kind).blocking;
}

export function isNeedsYouInList(kind: string): boolean {
  return needsYouPolicy(kind).inList;
}

export function isNeedsYouDismissable(kind: string): boolean {
  const policy = needsYouPolicy(kind);
  return policy.inList && !policy.blocking;
}

type NeedsYouItem = { kind: string; priority?: ActionPriority; count?: number };

/**
 * Keep one row per kind that belongs in the needs-you list.
 * Blocking items first, then by priority (critical → high → normal).
 */
export function partitionNeedsYou<T extends NeedsYouItem>(items: T[]): T[] {
  const byKind = new Map<string, T>();
  for (const item of items) {
    if (!isNeedsYouInList(item.kind)) continue;
    if ((item.count ?? 1) <= 0) continue;
    if (!byKind.has(item.kind)) byKind.set(item.kind, item);
  }
  return [...byKind.values()].sort((a, b) => {
    const aBlocking = isNeedsYouBlocking(a.kind) ? 0 : 1;
    const bBlocking = isNeedsYouBlocking(b.kind) ? 0 : 1;
    if (aBlocking !== bBlocking) return aBlocking - bBlocking;
    const aRank = PRIORITY_RANK[a.priority ?? 'normal'] ?? 2;
    const bRank = PRIORITY_RANK[b.priority ?? 'normal'] ?? 2;
    return aRank - bRank;
  });
}

/** Only dismissable kinds may be written to dismiss storage. */
export function dismissableNeedsYouItems<T extends NeedsYouItem>(
  items: T[]
): T[] {
  return items.filter((item) => isNeedsYouDismissable(item.kind));
}

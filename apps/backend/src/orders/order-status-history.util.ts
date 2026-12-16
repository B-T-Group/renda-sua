import { isUuid } from '../common/uuid.util';

/** Matches order_status_history_changed_by_type_check. */
export const ORDER_STATUS_HISTORY_CHANGED_BY_TYPES = [
  'client',
  'business',
  'agent',
  'system',
] as const;

export type OrderStatusHistoryChangedByType =
  (typeof ORDER_STATUS_HISTORY_CHANGED_BY_TYPES)[number];

const CHANGED_BY_TYPE_ALIASES: Record<string, OrderStatusHistoryChangedByType> =
  {
    user: 'client',
    admin: 'system',
    delegate: 'business',
  };

export const CREATE_STATUS_HISTORY_MUTATION = `
  mutation CreateStatusHistory(
    $orderId: uuid!
    $status: order_status!
    $notes: String
    $changedByType: String!
    $changedByUserId: uuid
  ) {
    insert_order_status_history(objects: [{
      order_id: $orderId
      status: $status
      notes: $notes
      changed_by_type: $changedByType
      changed_by_user_id: $changedByUserId
    }]) { affected_rows }
  }
`;

export type StatusHistoryInput = {
  orderId: string;
  status: string;
  notes?: string | null;
  changedByType: string;
  changedByUserId?: string | null;
};

export function statusHistoryUserId(value?: string | null): string | null {
  return isUuid(value) ? value.trim() : null;
}

export function normalizeChangedByType(
  value?: string | null
): OrderStatusHistoryChangedByType {
  const raw = (value ?? '').trim().toLowerCase();
  if (
    (ORDER_STATUS_HISTORY_CHANGED_BY_TYPES as readonly string[]).includes(raw)
  ) {
    return raw as OrderStatusHistoryChangedByType;
  }
  return CHANGED_BY_TYPE_ALIASES[raw] ?? 'system';
}

export function statusHistoryVariables(input: StatusHistoryInput) {
  return {
    orderId: input.orderId,
    status: input.status,
    notes: input.notes ?? null,
    changedByType: normalizeChangedByType(input.changedByType),
    changedByUserId: statusHistoryUserId(input.changedByUserId),
  };
}

export async function insertOrderStatusHistory(
  hasura: {
    executeMutation: (
      mutation: string,
      variables: Record<string, unknown>
    ) => Promise<unknown>;
  },
  input: StatusHistoryInput
): Promise<void> {
  await hasura.executeMutation(
    CREATE_STATUS_HISTORY_MUTATION,
    statusHistoryVariables(input)
  );
}

/** Shape of one order_status_history row as returned by the orders queries. */
export type OrderStatusHistoryRow = {
  id?: string;
  order_id?: string;
  status?: string;
  previous_status?: string | null;
  notes?: string | null;
  changed_by_type?: string | null;
  changed_by_user_id?: string | null;
  created_at?: string | null;
  changed_by_user?: unknown;
  [key: string]: unknown;
};

/**
 * Buyer-safe view of one status-history row. Internal staff notes and the
 * actor's identity (name, email, user id, agent/business/client profile) never
 * reach the client persona. The status, previous status, time and the actor
 * *type* ('business', 'agent', 'system', 'client') stay, so the timeline
 * still renders. A note survives only when the viewer wrote it themselves.
 */
export function toClientSafeStatusHistoryRow(
  row: OrderStatusHistoryRow,
  viewerUserId: string | null | undefined
): OrderStatusHistoryRow {
  const own =
    !!viewerUserId &&
    !!row.changed_by_user_id &&
    row.changed_by_user_id === viewerUserId;
  return {
    id: row.id,
    order_id: row.order_id,
    status: row.status,
    previous_status: row.previous_status ?? null,
    notes: own ? row.notes ?? null : null,
    changed_by_type: row.changed_by_type ?? null,
    created_at: row.created_at ?? null,
  };
}

/** Returns a copy of the order whose status history is safe for the buyer. */
export function withClientSafeStatusHistory<
  T extends { order_status_history?: OrderStatusHistoryRow[] | null }
>(order: T, viewerUserId: string | null | undefined): T {
  if (!order || !Array.isArray(order.order_status_history)) return order;
  return {
    ...order,
    order_status_history: order.order_status_history.map((row) =>
      toClientSafeStatusHistoryRow(row, viewerUserId)
    ),
  };
}

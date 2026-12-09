export type OrderStatusRecipient = {
  email?: string | null;
  type: string;
  userId?: string;
};

/**
 * Drops recipients whose user id matches the acting user (e.g. agent who picked up the order).
 */
export function excludeActorFromOrderStatusRecipients(
  recipients: OrderStatusRecipient[],
  actorUserId?: string | null,
  options?: { keepClient?: boolean }
): OrderStatusRecipient[] {
  if (actorUserId == null || String(actorUserId).trim() === '') {
    return recipients;
  }
  const id = String(actorUserId).trim();
  return recipients.filter(
    (r) =>
      !r.userId ||
      r.userId !== id ||
      // The client still gets client milestones (confirmed, ready) when they
      // are also the business account that changed the status (same-account
      // testing).
      (options?.keepClient === true && r.type === 'client')
  );
}

/** Statuses where the client must be told even if the client's own user acted. */
export function keepClientWhenActor(status: string): { keepClient: boolean } {
  return { keepClient: status === 'ready_for_pickup' || status === 'confirmed' };
}

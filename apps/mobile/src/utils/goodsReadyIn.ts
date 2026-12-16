/**
 * Ready time sent when the business confirms an order from the ready-time dialog.
 * Nothing is sent for store pay-after goods, or when the business chose
 * "I'll mark it ready myself" on a non-food ASAP order: the backend then keeps
 * the manual mark-ready flow and its reminder.
 */
export function readyInMinutesToSend(input: {
  storePayAfter: boolean;
  markMyself: boolean;
  goods: boolean;
  minutes: number | null;
}): number | undefined {
  if (input.storePayAfter) return undefined;
  if (input.goods && input.markMyself) return undefined;
  return input.minutes ?? undefined;
}

/** True when the confirm needs a valid ready time before it can be submitted. */
export function readyInRequired(input: {
  storePayAfter: boolean;
  markMyself: boolean;
  goods: boolean;
}): boolean {
  if (input.storePayAfter) return false;
  return !(input.goods && input.markMyself);
}

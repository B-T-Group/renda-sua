/**
 * Adds stable error codes to Cash at Delivery errors that are still thrown as
 * plain English messages, so mobile and web can show a localized message.
 */
const EXACT: Record<string, string> = {
  "Only internal delivery agents can pick up Cash at Delivery orders": 'CASH_AT_DELIVERY_INTERNAL_AGENT_REQUIRED',
  "Only internal delivery agents can handle Cash at Delivery orders": 'CASH_AT_DELIVERY_INTERNAL_AGENT_REQUIRED',
  "Only internal delivery agents can complete Cash at Delivery orders": 'CASH_AT_DELIVERY_INTERNAL_AGENT_REQUIRED',
  "This action is only valid for Cash at Delivery orders": 'CASH_AT_DELIVERY_INVALID_ORDER',
  "Only agent users can confirm paying merchant cash": 'CASH_AT_DELIVERY_NOT_AUTHORIZED',
  "Only agent users can view their cash ledger": 'CASH_AT_DELIVERY_NOT_AUTHORIZED',
  "Only the assigned agent can confirm merchant cash payment": 'CASH_AT_DELIVERY_NOT_AUTHORIZED',
  "Only business users can confirm cash receipt from the delivery agent": 'CASH_AT_DELIVERY_NOT_AUTHORIZED',
  "Only agent users can complete Cash at Delivery orders": 'CASH_AT_DELIVERY_NOT_AUTHORIZED',
  "Only the assigned agent can complete this Cash at Delivery order": 'CASH_AT_DELIVERY_NOT_AUTHORIZED',
  "You are not authorized to confirm cash receipt for this order": 'CASH_AT_DELIVERY_NOT_AUTHORIZED',
  'Remittance amount must be greater than zero': 'CASH_REMITTANCE_INVALID_AMOUNT',
  'Reimbursement amount must be greater than zero': 'CASH_REIMBURSEMENT_INVALID_AMOUNT',
  'Agent does not have a reimbursement due balance': 'CASH_REIMBURSEMENT_NONE_DUE',
};

export function withCashAtDeliveryErrorCode(body: object): object {
  const b = body as Record<string, unknown>;
  if (!b || typeof b !== 'object' || typeof b.message !== 'string') return body;
  if (b.code) return body;
  if (typeof b.error === 'string' && /^[A-Z][A-Z0-9_]+$/.test(b.error)) return body;

  let code: string | undefined = Object.prototype.hasOwnProperty.call(EXACT, b.message)
    ? EXACT[b.message]
    : undefined;
  if (
    !code &&
    /^Cannot (confirm merchant cash payment|confirm cash receipt|collect cash and complete delivery) in .+ status$/.test(
      b.message
    )
  ) {
    code = 'CASH_AT_DELIVERY_INVALID_STATUS';
  }
  if (!code && /^Reimbursement amount \(.+\) exceeds reimbursement due \(.+\)$/.test(b.message)) {
    code = 'CASH_REIMBURSEMENT_EXCEEDS_DUE';
  }
  return code ? { ...b, code } : body;
}

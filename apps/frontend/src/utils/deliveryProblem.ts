export interface DeliveryProblemReason {
  id: string;
  reason_key?: string;
  reason?: string;
  reason_en?: string;
  reason_fr?: string;
  is_active?: boolean;
}

export interface DeliveryProblemOrder {
  id: string;
  order_number: string;
  current_status: string;
  assigned_agent_id?: string | null;
  payment_method?: string | null;
  payment_timing?: string | null;
  payment_status?: string | null;
}

const PRIMARY = [
  'client_unreachable',
  'client_refused_to_pay',
  'client_refused_to_collect',
  'address_not_found',
];

/** The backend only allows an agent to fail a delivery that is out for delivery. */
export function canReportDeliveryProblem(
  order: DeliveryProblemOrder | null | undefined
): boolean {
  if (
    !order ||
    order.current_status !== 'out_for_delivery' ||
    !order.assigned_agent_id
  )
    return false;
  return !(
    order.payment_method === 'cash_at_delivery' &&
    order.payment_status === 'paid'
  );
}

export function deliveryProblemReasons<T extends DeliveryProblemReason>(
  reasons: T[],
  order: Pick<
    DeliveryProblemOrder,
    'payment_method' | 'payment_timing' | 'payment_status'
  >
): T[] {
  const payOnDelivery =
    order.payment_method === 'cash_at_delivery' ||
    (order.payment_timing === 'pay_at_delivery' &&
      order.payment_status !== 'paid');
  const active = reasons.filter(
    (r) =>
      r.is_active !== false &&
      (r.reason_key !== 'client_refused_to_pay' || payOnDelivery)
  );
  const main = PRIMARY.flatMap((key) =>
    active.filter((r) => r.reason_key === key)
  );
  const rest = active.filter(
    (r) => !PRIMARY.includes(r.reason_key ?? '') && r.reason_key !== 'other'
  );
  return [...main, ...rest, ...active.filter((r) => r.reason_key === 'other')];
}

export function deliveryProblemLabel(
  reason: DeliveryProblemReason,
  language: string,
  translate: (key: string) => string
): string {
  const key = reason.reason_key ?? '';
  if (PRIMARY.includes(key) || key === 'other') {
    return translate('agentDeliveryProblem.reasons.' + key);
  }
  return language.startsWith('fr')
    ? reason.reason_fr ?? reason.reason ?? reason.reason_en ?? ''
    : reason.reason_en ?? reason.reason ?? reason.reason_fr ?? '';
}

export function isDeliveryProblemValid(
  reason: DeliveryProblemReason | undefined,
  notes: string
): boolean {
  return !!reason && (reason.reason_key !== 'other' || notes.trim().length > 0);
}

export interface DeliveryProblemReimbursement {
  amount: number;
  currency: string;
  /** Review status. Missing on older backends, treated as pending review. */
  status?: 'pending' | 'approved' | 'rejected' | null;
  rejection_reason?: string | null;
}

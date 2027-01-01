export type AgentOrderPrimaryCtaId =
  | 'claim'
  | 'pickUp'
  | 'outForDelivery'
  | 'requestPayment'
  | 'confirmCashCollected'
  | 'markDelivered'
  | 'clientCouldNotConfirm';

export type AgentOrderPrimaryCtaInput = {
  status: string;
  assignedAgentId?: string | null;
  agentSuspended?: boolean;
  needsPayAtDeliveryActions?: boolean;
  cashAtDelivery?: boolean;
  /** GET /delivery-confirmation — fallback CTA only when this is true. */
  canSubmitFallback?: boolean;
};

/** Single sticky primary action for AgentOrderDetail. Null hides the footer. */
export function resolveAgentOrderPrimaryCta(
  input: AgentOrderPrimaryCtaInput
): AgentOrderPrimaryCtaId | null {
  const status = input.status;
  if (status === 'ready_for_pickup' && !input.assignedAgentId && !input.agentSuspended) {
    return 'claim';
  }
  if (status === 'assigned_to_agent') return 'pickUp';
  // POST /orders/out_for_delivery accepts picked_up and in_transit (start_transit is optional).
  if (status === 'picked_up' || status === 'in_transit') return 'outForDelivery';
  if (
    input.cashAtDelivery &&
    (status === 'out_for_delivery' || status === 'awaiting_client_confirmation')
  ) {
    return 'confirmCashCollected';
  }
  if (status === 'out_for_delivery') {
    return input.needsPayAtDeliveryActions ? 'requestPayment' : 'markDelivered';
  }
  if (status === 'awaiting_client_confirmation' && input.canSubmitFallback) {
    return 'clientCouldNotConfirm';
  }
  return null;
}

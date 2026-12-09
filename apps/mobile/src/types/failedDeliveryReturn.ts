export type FailedDeliveryReturnState =
  | 'pending'
  | 'at_hub'
  | 'handed_over'
  | 'accepted'
  | 'disputed'
  | 'closed';

export type FailedDeliveryReturnFault = 'agent_fault' | 'client_fault' | 'item_fault';

export type FailedDeliveryReturnDestination = 'store' | 'hub';

/** GET /failed-delivery-returns/order/:orderId (`return` is null when the order has none). */
export interface FailedDeliveryReturn {
  id: string;
  order_id: string;
  order_number: string;
  fault: FailedDeliveryReturnFault;
  state: FailedDeliveryReturnState;
  /** Earnings taken back when the seller accepts (item fault only; 0 otherwise). */
  clawback_amount: number;
  currency: string;
  handover_destination: FailedDeliveryReturnDestination | null;
  handover_reference: string | null;
  at_hub_at?: string | null;
  handed_over_at?: string | null;
  responded_at?: string | null;
}

export interface FailedDeliveryReturnResponse {
  success: boolean;
  return: FailedDeliveryReturn | null;
}

export interface FailedDeliveryHandoverBody {
  destination?: FailedDeliveryReturnDestination;
  reference?: string;
  note?: string;
}

export interface FailedDeliveryHandoverResponse {
  success: boolean;
  state: FailedDeliveryReturnState;
}

export interface FailedDeliveryAcceptResponse {
  success: boolean;
  state: FailedDeliveryReturnState;
  /** Part of `clawback_amount` that could not be taken back (the seller already cashed out). */
  clawback_shortfall: number;
}

export interface FailedDeliveryDisputeResponse {
  success: boolean;
  state: FailedDeliveryReturnState;
}

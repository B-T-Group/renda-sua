export type FailedDeliveryReturnState =
  | 'pending'
  | 'at_hub'
  | 'handed_over'
  | 'accepted'
  | 'disputed'
  | 'closed';

export type FailedDeliveryReturnFault =
  | 'agent_fault'
  | 'client_fault'
  | 'item_fault';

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

/** What the agent sees on a failed order, by return state. */
export type AgentReturnKind =
  | 'bring_back'
  | 'at_hub'
  | 'waiting_store'
  | 'checking'
  | 'none';

/** What the seller sees on a failed order, by return state. */
export type SellerReturnKind =
  | 'awaiting_handover'
  | 'at_hub'
  | 'answer'
  | 'disputed'
  | 'accepted'
  | 'closed'
  | 'none';

/** Only failed orders can have a return, so only they ever ask the backend. */
export function orderMayHaveReturn(status: string | null | undefined): boolean {
  return status === 'failed';
}

export function agentReturnKind(
  ret: FailedDeliveryReturn | null | undefined
): AgentReturnKind {
  switch (ret?.state) {
    case 'pending':
      return 'bring_back';
    case 'at_hub':
      return 'at_hub';
    case 'handed_over':
      return 'waiting_store';
    case 'disputed':
      return 'checking';
    default:
      return 'none';
  }
}

export function sellerReturnKind(
  ret: FailedDeliveryReturn | null | undefined
): SellerReturnKind {
  switch (ret?.state) {
    case 'pending':
      return 'awaiting_handover';
    case 'at_hub':
      return 'at_hub';
    case 'handed_over':
      return 'answer';
    case 'disputed':
      return 'disputed';
    case 'accepted':
      return 'accepted';
    case 'closed':
      return 'closed';
    default:
      return 'none';
  }
}

/** Accepting takes the order's earnings back only for an item fault with money at stake. */
export function earningsAtStake(
  ret: FailedDeliveryReturn | null | undefined
): boolean {
  return ret?.fault === 'item_fault' && Number(ret.clawback_amount) > 0;
}

/** What was actually taken back: the planned amount minus what the seller had already cashed out. */
export function amountTakenBack(
  clawbackAmount: number,
  shortfall: number | null | undefined
): number {
  const taken = Number(clawbackAmount) - Math.max(0, Number(shortfall) || 0);
  return Math.max(0, Math.round(taken * 100) / 100);
}

export type DisputeChoice = 'missing' | 'damaged' | 'wrong';

/** Ops read the note, so it stays in one language whatever the seller's app language. */
const DISPUTE_LABELS: Record<DisputeChoice, string> = {
  missing: 'Item missing',
  damaged: 'Item damaged',
  wrong: 'Not what was sent',
};

export const DISPUTE_CHOICES: DisputeChoice[] = ['missing', 'damaged', 'wrong'];

export function buildDisputeNote(
  choice: DisputeChoice | null,
  line: string
): string {
  const extra = line.trim();
  const base = choice ? DISPUTE_LABELS[choice] : '';
  const note = base && extra ? `${base}: ${extra}` : base || extra;
  return note.slice(0, 500);
}

/** The dispute button needs at least a choice or a line (the backend requires a note). */
export function canSendDispute(
  choice: DisputeChoice | null,
  line: string
): boolean {
  return buildDisputeNote(choice, line).length > 0;
}

/** A hub drop needs the hub's name; the store drop does not. */
export function canSendHandover(
  destination: 'store' | 'hub',
  reference: string
): boolean {
  return destination === 'store' || reference.trim().length > 0;
}

/** The order's return after an agent handover, without waiting for a second GET. */
export function afterHandover(
  ret: FailedDeliveryReturn,
  destination: 'store' | 'hub',
  reference: string,
  state: FailedDeliveryReturnState
): FailedDeliveryReturn {
  return {
    ...ret,
    state,
    handover_destination: destination,
    handover_reference:
      destination === 'hub' ? reference.trim() : ret.handover_reference,
  };
}

/** Overdue only while the item is still with the agent (the order stays deliverable). */
const IN_DELIVERY_STATUSES = new Set([
  'picked_up',
  'in_transit',
  'out_for_delivery',
]);

export function isDeliveryOverdue(order: {
  current_status?: string | null;
  delivery_overdue_at?: string | null;
}): boolean {
  return (
    Boolean(order.delivery_overdue_at) &&
    IN_DELIVERY_STATUSES.has(order.current_status ?? '')
  );
}

/** The store name shown on the agent's card (location first: it is where they walk). */
export function returnStoreName(order: {
  business_location?: { name?: string | null } | null;
  business?: { name?: string | null } | null;
}): string {
  return (
    order.business_location?.name?.trim() || order.business?.name?.trim() || ''
  );
}

/** One short line for the agent: street and city of the store. */
export function returnStoreAddress(order: {
  business_location?: {
    address?: { address_line_1?: string | null; city?: string | null } | null;
  } | null;
}): string {
  const a = order.business_location?.address;
  return [a?.address_line_1, a?.city]
    .map((v) => (v ?? '').trim())
    .filter(Boolean)
    .join(', ');
}

export function returnAgentFirstName(order: {
  assigned_agent?: { user?: { first_name?: string | null } | null } | null;
}): string {
  return order.assigned_agent?.user?.first_name?.trim() || '';
}

export type ReturnItemLine = {
  id: string;
  name: string;
  quantity: number;
  imageUrl: string | null;
};

export function returnItemLines(order: {
  order_items?: Array<{
    id: string;
    quantity: number;
    item_name?: string | null;
    variant_name?: string | null;
    variant_snapshot?: { image_url?: string | null } | null;
    item?: {
      name?: string | null;
      item_images?: Array<{ image_url?: string | null }> | null;
    } | null;
  }> | null;
}): ReturnItemLine[] {
  return (order.order_items ?? []).map((line) => {
    const name = (line.item?.name ?? line.item_name ?? '').trim();
    const variant = line.variant_name?.trim();
    const imageUrl =
      line.variant_snapshot?.image_url?.trim() ||
      line.item?.item_images?.[0]?.image_url?.trim() ||
      null;
    return {
      id: line.id,
      name: variant ? `${name} · ${variant}` : name,
      quantity: line.quantity,
      imageUrl,
    };
  });
}

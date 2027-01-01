/**
 * Maps product-order status × persona × fulfillment → phase, next step, primary CTA.
 * Keep in sync with apps/frontend/src/utils/orderPhase.ts
 */

import {
  isCookedFoodOrderSnapshot,
  shouldUseCookedFoodConfirmModal,
  type CookedFoodOrderLike,
} from './cookedFoodOrder';

export type OrderPhase =
  | 'pay'
  | 'confirm'
  | 'prepare'
  | 'ready'
  | 'in_delivery'
  | 'done';

export type OrderPhaseRole = 'client' | 'business' | 'agent';

export type OrderHubGroup = 'action_needed' | 'waiting' | 'past';

export type OrderHubFilter = OrderHubGroup | 'all';

export type BusinessOrderQueue =
  | 'confirm'
  | 'prep'
  | 'pickup'
  | 'issues'
  | 'all';

export type OrderPrimaryActionId =
  | 'pay'
  | 'cancel'
  | 'confirm'
  | 'mark_ready'
  | 'mark_shipped'
  | 'update_tracking'
  | 'confirm_receipt'
  | 'claim'
  | 'pick_up'
  | 'out_for_delivery'
  | 'complete_delivery'
  | 'confirm_pickup'
  | 'collect_pickup_payment'
  | 'send_pin'
  | 'complete'
  | 'rate'
  | 'open_refunds'
  | 'generate_overwrite'
  | 'reconcile_cash'
  | 'none';

export interface OrderPhaseInput {
  status?: string | null;
  fulfillmentMethod?: string | null;
  paymentTiming?: string | null;
  paymentStatus?: string | null;
  paymentMethod?: string | null;
  assignedAgentId?: string | null;
  reconciliationStatus?: string | null;
  isCookedFoodPickup?: boolean | null;
  payAfterMerchantConfirm?: boolean | null;
  payAfterAgentAssigned?: boolean | null;
  /** Pay-after order that is NOT cooked food (flagged-location goods): use "store" wording. */
  payAfterStoreWording?: boolean | null;
  /** GET /delivery-confirmation. Doorstep PIN only when true. */
  usesLegacyPin?: boolean | null;
  /** Eat-in cooked food (customer eats at the restaurant). */
  eatIn?: boolean | null;
}

export interface OrderPhaseInfo {
  phase: OrderPhase;
  labelKey: string;
  nextStepKey: string | null;
  hubGroup: OrderHubGroup;
  businessQueue: BusinessOrderQueue | null;
  primaryActionId: OrderPrimaryActionId;
}

const PHASE_LABEL: Record<OrderPhase, string> = {
  pay: 'orders.phases.pay',
  confirm: 'orders.phases.confirm',
  prepare: 'orders.phases.prepare',
  ready: 'orders.phases.ready',
  in_delivery: 'orders.phases.inDelivery',
  done: 'orders.phases.done',
};

const REFUND_STATUSES = new Set([
  'refunded',
  'refund_requested',
  'refund_approved_full',
  'refund_approved_partial',
  'refund_approved_replace',
  'refund_processing',
  'refund_rejected',
  'refund_failed',
]);

const DONE_STATUSES = new Set([
  'complete',
  'cancelled',
  'failed',
  'delivered',
  ...REFUND_STATUSES,
]);

function isPickup(input: OrderPhaseInput): boolean {
  return (
    input.fulfillmentMethod === 'pickup' ||
    input.paymentTiming === 'pay_at_pickup'
  );
}

function isShipping(input: OrderPhaseInput): boolean {
  return input.fulfillmentMethod === 'shipping';
}

function ofdNextStepKey(role: OrderPhaseRole, input: OrderPhaseInput): string {
  const pin = isPinEligible(input);
  if (role === 'client') return pin ? 'orders.nextStep.ofdClientPin' : 'orders.nextStep.ofdClient';
  if (role === 'agent') return pin ? 'orders.nextStep.ofdAgent' : 'orders.nextStep.ofdAgentMark';
  return pin ? 'orders.nextStep.ofdBusiness' : 'orders.nextStep.ofdBusinessConfirm';
}

function awaitingConfirmNextStepKey(role: OrderPhaseRole): string {
  if (role === 'client') return 'orders.nextStep.awaitingClientConfirm';
  if (role === 'agent') return 'orders.nextStep.awaitingAgentConfirm';
  return 'orders.nextStep.awaitingBusinessConfirm';
}

function isPinEligible(input: OrderPhaseInput): boolean {
  if (!isPickup(input) && input.usesLegacyPin !== true) return false;
  // Pay-after MoMo delivery is prepaid once paid; PIN like pay_now.
  if ((input.payAfterMerchantConfirm === true || input.payAfterAgentAssigned === true) && !isPickup(input)) {
    return true;
  }
  if (input.paymentTiming === 'pay_at_delivery') return false;
  if (input.paymentTiming === 'pay_at_pickup') return false;
  if (input.paymentMethod === 'pay_on_delivery') return false;
  return true;
}

function readyPickupClientNextStepKey(input: OrderPhaseInput): string {
  // Cash at Pickup: pay the store in cash; the store completes the order.
  if (input.paymentMethod === 'cash_at_pickup') {
    return 'orders.nextStep.readyPickupCashAtPickupClient';
  }
  if (isPayAtPickupPending(input)) {
    return input.eatIn
      ? 'orders.nextStep.readyEatInPayClient'
      : 'orders.nextStep.readyPickupPayAtPickupClient';
  }
  if (input.eatIn) return 'orders.nextStep.readyEatInCompleteClient';
  if (isCookedFoodPickup(input)) {
    return 'orders.nextStep.readyPickupCompleteClient';
  }
  return 'orders.nextStep.readyPickupCompleteOrderClient';
}

export function isPayAtPickupPending(input: OrderPhaseInput): boolean {
  if (input.paymentTiming !== 'pay_at_pickup') return false;
  const payment = input.paymentStatus;
  return payment !== 'paid' && payment !== 'authorized';
}

function isCookedFoodPickup(input: OrderPhaseInput): boolean {
  return input.isCookedFoodPickup === true;
}

function isPayAfterAgentAssignedAwaitingPayment(input: OrderPhaseInput): boolean {
  if (input.payAfterAgentAssigned !== true) return false;
  const payment = input.paymentStatus;
  return payment !== 'paid' && payment !== 'authorized';
}

function isCookedFoodAwaitingPayment(input: OrderPhaseInput): boolean {
  if (input.payAfterMerchantConfirm !== true) return false;
  const payment = input.paymentStatus;
  return payment !== 'paid' && payment !== 'authorized';
}

function readyPickupBusinessNextStepKey(input: OrderPhaseInput): string {
  if (isPayAtPickupPending(input)) {
    return 'orders.nextStep.readyPickupWaitClientPayBusiness';
  }
  return 'orders.nextStep.readyPickupAskClientCompleteBusiness';
}

function resolvePhase(input: OrderPhaseInput): OrderPhase {
  const s = input.status ?? '';
  if (DONE_STATUSES.has(s) || REFUND_STATUSES.has(s)) return 'done';
  if (s === 'pending_payment') return 'pay';
  if (s === 'pending') return 'confirm';
  if (s === 'confirmed' || s === 'preparing' || s === 'awaiting_shipment') {
    return 'prepare';
  }
  if (s === 'ready_for_pickup') return 'ready';
  if (s === 'shipped' || s === 'in_delivery') return 'in_delivery';
  if (
    s === 'assigned_to_agent' ||
    s === 'picked_up' ||
    s === 'in_transit' ||
    s === 'out_for_delivery' ||
    s === 'awaiting_client_confirmation' ||
    s === 'pending_auto_complete'
  ) {
    return 'in_delivery';
  }
  return 'confirm';
}

function nextStepKeyFor(
  phase: OrderPhase,
  role: OrderPhaseRole,
  input: OrderPhaseInput
): string | null {
  const s = input.status ?? '';
  const pickup = isPickup(input);
  const shipping = isShipping(input);

  if (phase === 'done') {
    if (s === 'complete') return `orders.nextStep.complete${capitalize(role)}`;
    if (s === 'delivered') return `orders.nextStep.delivered${capitalize(role)}`;
    if (s === 'refund_requested') return 'orders.nextStep.refundRequested';
    if (s === 'cancelled' || s === 'failed') return null;
    return null;
  }

  if (phase === 'pay') {
    return role === 'client'
      ? 'orders.nextStep.payClient'
      : 'orders.nextStep.payBusiness';
  }
  if (phase === 'confirm') {
    return role === 'client'
      ? 'orders.nextStep.confirmClient'
      : role === 'business'
        ? 'orders.nextStep.confirmBusiness'
        : null;
  }
  if (phase === 'prepare') {
    if (isCookedFoodAwaitingPayment(input) && role === 'business') {
      return input.payAfterStoreWording
        ? 'orders.nextStep.payAfterWaitPaymentBusiness'
        : 'orders.nextStep.cookedFoodWaitPaymentBusiness';
    }
    if (isCookedFoodAwaitingPayment(input) && role === 'client') {
      return input.payAfterStoreWording
        ? 'orders.nextStep.payAfterWaitPaymentClient'
        : 'orders.nextStep.cookedFoodWaitPaymentClient';
    }
    if (
      input.payAfterMerchantConfirm === true &&
      input.payAfterStoreWording &&
      role === 'business'
    ) {
      return 'orders.nextStep.payAfterPaidMarkReadyBusiness';
    }
    if (shipping) {
      return role === 'client'
        ? 'orders.nextStep.prepareShippingClient'
        : role === 'business'
          ? 'orders.nextStep.prepareShippingBusiness'
          : null;
    }
    if (input.eatIn && role === 'business') {
      return 'orders.nextStep.prepareEatInBusiness';
    }
    return role === 'client'
      ? 'orders.nextStep.prepareClient'
      : role === 'business'
        ? 'orders.nextStep.prepareBusiness'
        : null;
  }
  if (phase === 'ready') {
    if (pickup) {
      return role === 'client'
        ? readyPickupClientNextStepKey(input)
        : role === 'business'
          ? readyPickupBusinessNextStepKey(input)
          : null;
    }
    return role === 'client'
      ? 'orders.nextStep.readyDeliveryClient'
      : role === 'business'
        ? 'orders.nextStep.readyDeliveryBusiness'
        : role === 'agent'
          ? 'orders.nextStep.readyAgent'
          : null;
  }
  if (phase === 'in_delivery') {
    if (shipping) {
      return role === 'client'
        ? 'orders.nextStep.shippingClient'
        : role === 'business'
          ? 'orders.nextStep.shippingBusiness'
          : null;
    }
    if (s === 'out_for_delivery') return ofdNextStepKey(role, input);
    if (s === 'awaiting_client_confirmation' || s === 'pending_auto_complete') {
      return awaitingConfirmNextStepKey(role);
    }
    if (s === 'assigned_to_agent' && isPayAfterAgentAssignedAwaitingPayment(input)) {
      if (role === 'client') return 'orders.nextStep.assignedPayAfterClient';
      if (role === 'agent') return 'orders.nextStep.assignedWaitClientPayAgent';
      return 'orders.nextStep.assignedWaitClientPayBusiness';
    }
    if (role === 'agent') {
      if (s === 'assigned_to_agent') return 'orders.nextStep.pickUpAgent';
      if (s === 'picked_up' || s === 'in_transit') {
        return 'orders.nextStep.outForDeliveryAgent';
      }
      return 'orders.nextStep.inDeliveryAgent';
    }
    return role === 'client'
      ? 'orders.nextStep.inDeliveryClient'
      : 'orders.nextStep.inDeliveryBusiness';
  }
  return null;
}

function capitalize(role: OrderPhaseRole): string {
  return role.charAt(0).toUpperCase() + role.slice(1);
}

function clientHubNeedsAction(
  phase: OrderPhase,
  input: OrderPhaseInput
): boolean {
  if (phase === 'pay') return true;
  if (phase === 'ready' && isPickup(input)) return true;
  if (
    isShipping(input) &&
    (input.status === 'shipped' || input.status === 'in_delivery')
  ) {
    return true;
  }
  if (phase !== 'in_delivery') return false;
  const status = input.status ?? '';
  return (
    status === 'out_for_delivery' ||
    status === 'awaiting_client_confirmation' ||
    status === 'pending_auto_complete'
  );
}

function hubGroupFor(
  phase: OrderPhase,
  role: OrderPhaseRole,
  input: OrderPhaseInput
): OrderHubGroup {
  if (phase === 'done') {
    const s = input.status ?? '';
    // Client: confirm-receipt only works from out_for_delivery,
    // awaiting_client_confirmation and pending_auto_complete, so a plain
    // `delivered` order has nothing to do and belongs in Past with the rest.
    if (
      role === 'business' &&
      (s === 'delivered' || s === 'refund_requested')
    ) {
      return 'action_needed';
    }
    return 'past';
  }

  if (role === 'client') {
    return clientHubNeedsAction(phase, input) ? 'action_needed' : 'waiting';
  }

  if (role === 'business') {
    if (phase === 'prepare' && isCookedFoodAwaitingPayment(input)) {
      return 'waiting';
    }
    if (
      phase === 'confirm' ||
      phase === 'prepare' ||
      (phase === 'ready' && isPickup(input) && !isCookedFoodPickup(input)) ||
      input.reconciliationStatus === 'pending_manual_reconciliation' ||
      input.status === 'refund_requested'
    ) {
      return 'action_needed';
    }
    return 'waiting';
  }

  // agent
  if (isShipping(input)) return 'waiting';
  if (phase === 'ready' || phase === 'in_delivery') return 'action_needed';
  return 'waiting';
}

function businessQueueFor(
  phase: OrderPhase,
  input: OrderPhaseInput
): BusinessOrderQueue | null {
  if (input.reconciliationStatus === 'pending_manual_reconciliation') {
    return 'issues';
  }
  const s = input.status ?? '';
  if (s === 'refund_requested' || s === 'failed') return 'issues';
  if (phase === 'confirm') return 'confirm';
  if (phase === 'prepare') return 'prep';
  if (phase === 'ready' && isPickup(input)) return 'pickup';
  if (s === 'out_for_delivery') return 'issues';
  return null;
}

function primaryActionFor(
  phase: OrderPhase,
  role: OrderPhaseRole,
  input: OrderPhaseInput
): OrderPrimaryActionId {
  if (isShipping(input)) return shippingPrimaryAction(phase, role, input);
  return standardPrimaryAction(phase, role, input);
}

function shippingPrimaryAction(
  phase: OrderPhase,
  role: OrderPhaseRole,
  input: OrderPhaseInput
): OrderPrimaryActionId {
  const s = input.status ?? '';
  if (role === 'agent') return 'none';
  if (role === 'client') {
    if (phase === 'pay') return 'pay';
    if (s === 'shipped' || s === 'in_delivery') return 'confirm_receipt';
    if (s === 'complete') return 'rate';
    return 'none';
  }
  if (s === 'refund_requested') return 'open_refunds';
  if (phase === 'confirm') return 'confirm';
  if (phase === 'prepare') return 'mark_shipped';
  if (phase === 'in_delivery') return 'update_tracking';
  return 'none';
}

function standardPrimaryAction(
  phase: OrderPhase,
  role: OrderPhaseRole,
  input: OrderPhaseInput
): OrderPrimaryActionId {
  const s = input.status ?? '';
  const pickup = isPickup(input);

  if (input.reconciliationStatus === 'pending_manual_reconciliation' && role === 'business') {
    return 'reconcile_cash';
  }

  if (role === 'client') {
    if (phase === 'pay') return 'pay';
    if (isCookedFoodAwaitingPayment(input)) return 'pay';
    if (s === 'assigned_to_agent' && isPayAfterAgentAssignedAwaitingPayment(input)) return 'pay';
    if (phase === 'ready' && pickup && isPayAtPickupPending(input)) {
      return 'complete';
    }
    if (
      phase === 'ready' &&
      pickup &&
      (input.paymentStatus === 'authorized' || input.paymentStatus === 'paid')
    ) {
      return 'complete';
    }
    // Delivery PIN removed: legacy PIN orders get no client "Send PIN" action.
    if (s === 'out_for_delivery' && isPinEligible(input)) return 'none';
    if (
      s === 'out_for_delivery' ||
      s === 'awaiting_client_confirmation' ||
      s === 'pending_auto_complete'
    ) {
      return 'confirm_receipt';
    }
    if (s === 'complete') return 'rate';
    return 'none';
  }

  if (role === 'business') {
    if (s === 'refund_requested') return 'open_refunds';
    if (phase === 'confirm') return 'confirm';
    if (phase === 'prepare') {
      if (isCookedFoodAwaitingPayment(input)) return 'none';
      return 'mark_ready';
    }
    if (phase === 'ready' && pickup) {
      return 'none';
    }
    if (
      s === 'out_for_delivery' ||
      s === 'awaiting_client_confirmation' ||
      s === 'pending_auto_complete'
    ) {
      return 'generate_overwrite';
    }
    if (s === 'delivered') return 'complete';
    return 'none';
  }

  if (s === 'ready_for_pickup' && !pickup) return 'claim';
  if (s === 'assigned_to_agent') {
    if (isPayAfterAgentAssignedAwaitingPayment(input)) return 'none';
    return 'pick_up';
  }
  if (s === 'picked_up' || s === 'in_transit') return 'out_for_delivery';
  if (s === 'out_for_delivery') return 'complete_delivery';
  return 'none';
}

export function resolveOrderPhase(
  input: OrderPhaseInput,
  role: OrderPhaseRole
): OrderPhaseInfo {
  const phase = resolvePhase(input);
  return {
    phase,
    labelKey: PHASE_LABEL[phase],
    nextStepKey: nextStepKeyFor(phase, role, input),
    hubGroup: hubGroupFor(phase, role, input),
    businessQueue: businessQueueFor(phase, input),
    primaryActionId: primaryActionFor(phase, role, input),
  };
}

export const BUSINESS_ORDER_QUEUE_FILTERS: BusinessOrderQueue[] = [
  'confirm',
  'prep',
  'pickup',
  'issues',
  'all',
];

export function matchesBusinessOrderQueue(
  info: OrderPhaseInfo,
  filter: BusinessOrderQueue
): boolean {
  if (filter === 'all') return true;
  return info.businessQueue === filter;
}

export function matchesOrderHub(
  info: OrderPhaseInfo,
  filter: OrderHubFilter
): boolean {
  if (filter === 'all') return true;
  return info.hubGroup === filter;
}

/** Progress steps for UI steppers — pickup skips delivery transit. */
export function orderProgressSteps(fulfillmentMethod?: string | null): string[] {
  if (fulfillmentMethod === 'pickup') {
    return ['pending', 'confirmed', 'ready_for_pickup', 'complete'];
  }
  if (fulfillmentMethod === 'shipping') {
    return ['pending', 'confirmed', 'shipped', 'complete'];
  }
  return [
    'pending',
    'confirmed',
    'ready_for_pickup',
    'assigned_to_agent',
    'out_for_delivery',
    'complete',
  ];
}

export const DELIVERY_JOURNEY_STEPS = [
  'placed',
  'confirmed',
  'preparing',
  'on_the_way',
  'delivered',
] as const;

export const PICKUP_JOURNEY_STEPS = [
  'placed',
  'confirmed',
  'preparing',
  'picked_up',
] as const;

export type ClientJourneyStep =
  | (typeof DELIVERY_JOURNEY_STEPS)[number]
  | (typeof PICKUP_JOURNEY_STEPS)[number];

export function isClientJourneyPickup(input: {
  fulfillmentMethod?: string | null;
  paymentTiming?: string | null;
}): boolean {
  return (
    input.fulfillmentMethod === 'pickup' ||
    input.paymentTiming === 'pay_at_pickup'
  );
}

export function clientJourneySteps(pickup: boolean): readonly ClientJourneyStep[] {
  return pickup ? PICKUP_JOURNEY_STEPS : DELIVERY_JOURNEY_STEPS;
}

export function clientJourneyActiveIndex(phase: string, stepCount: number): number {
  if (phase === 'done') return Math.max(0, stepCount - 1);
  if (phase === 'in_delivery') return Math.min(3, stepCount - 1);
  if (phase === 'ready' || phase === 'prepare') return 2;
  if (phase === 'confirm') return 1;
  return 0;
}

export function clientJourneyMessage(
  phase: string,
  pickup: boolean
): { key: string; fallback: string } {
  if (phase === 'in_delivery') {
    return { key: 'client.journey.onTheWay', fallback: 'Your order is on the way.' };
  }
  if (phase === 'ready' && pickup) return readyPickupJourneyMessage();
  if (phase === 'prepare' || phase === 'ready') return preparingJourneyMessage();
  if (phase === 'done') return doneJourneyMessage(pickup);
  if (phase === 'pay') {
    return { key: 'client.journey.pay', fallback: 'Payment is the next step.' };
  }
  return placedJourneyMessage();
}

function readyPickupJourneyMessage(): { key: string; fallback: string } {
  return {
    key: 'client.journey.messageReadyPickup',
    fallback: 'Ready for pickup.',
  };
}

function preparingJourneyMessage(): { key: string; fallback: string } {
  return {
    key: 'client.journey.messagePreparing',
    fallback: 'Your order is being prepared.',
  };
}

function doneJourneyMessage(pickup: boolean): { key: string; fallback: string } {
  if (pickup) {
    return {
      key: 'client.journey.messagePickedUp',
      fallback: 'Your order was picked up.',
    };
  }
  return {
    key: 'client.journey.messageDelivered',
    fallback: 'Your order was delivered.',
  };
}

function placedJourneyMessage(): { key: string; fallback: string } {
  return {
    key: 'client.journey.messagePlaced',
    fallback: 'Your order is with the store.',
  };
}

const JOURNEY_STEP_LABELS: Record<string, string> = {
  placed: 'Placed',
  confirmed: 'Confirmed',
  preparing: 'Preparing',
  on_the_way: 'On the way',
  delivered: 'Delivered',
  picked_up: 'Picked up',
};

export function clientJourneyStepFallback(step: string): string {
  return JOURNEY_STEP_LABELS[step] ?? step;
}

export function messagesDefaultExpandedForOrder(status: string): boolean {
  return (
    status === 'out_for_delivery' ||
    status === 'awaiting_client_confirmation' ||
    status === 'pending_auto_complete' ||
    status === 'picked_up' ||
    status === 'in_transit' ||
    status === 'assigned_to_agent'
  );
}

export const ORDER_PRIMARY_ACTION_LABEL: Record<
  OrderPrimaryActionId,
  [string, string]
> = {
  pay: ['orders.actions.completePayment', 'Complete payment'],
  cancel: ['orders.actions.cancel', 'Cancel order'],
  confirm: ['orders.actions.confirm', 'Confirm order'],
  mark_ready: ['orders.actions.markReady', 'Ready'],
  mark_shipped: ['orders.shipping.markShipped', 'Mark as shipped'],
  update_tracking: ['orders.shipping.updateTracking', 'Update tracking'],
  confirm_receipt: ['orders.shipping.confirmReceipt', 'I received my order'],
  claim: ['orders.actions.claim', 'Claim order'],
  pick_up: ['orders.actions.pickUp', 'Pick up'],
  out_for_delivery: ['orders.actions.outForDelivery', 'Out for delivery'],
  complete_delivery: ['orders.actions.completeDelivery', 'Complete delivery'],
  confirm_pickup: ['orders.actions.confirmPickup', 'Confirm pickup'],
  collect_pickup_payment: [
    'orders.actions.collectPickupPayment',
    'Collect pickup payment',
  ],
  // Delivery PIN removed: never label a client action "Send PIN".
  send_pin: ['client.home.liveOrders.ctaView', 'View order'],
  complete: ['orders.actions.complete', 'Complete order'],
  rate: ['orders.actions.rate', 'Rate order'],
  open_refunds: ['orders.actions.openRefunds', 'Manage refund'],
  generate_overwrite: [
    'orders.actions.generateOverwrite',
    'Generate overwrite code',
  ],
  reconcile_cash: ['orders.actions.reconcileCash', 'Reconcile cash'],
  none: ['orders.actions.none', ''],
};

export type OrderPhaseSource = CookedFoodOrderLike & {
  current_status?: string | null;
  fulfillment_method?: string | null;
  payment_timing?: string | null;
  payment_status?: string | null;
  payment_method?: string | null;
  assigned_agent_id?: string | null;
  reconciliation_status?: string | null;
  is_cooked_food_pickup?: boolean | null;
  pay_after_merchant_confirm?: boolean | null;
  pay_after_agent_assigned?: boolean | null;
  uses_legacy_pin?: boolean | null;
};

/** Build OrderPhaseInput from a typical order-shaped object. */
export function orderToPhaseInput(
  order: OrderPhaseSource,
  extras?: { usesLegacyPin?: boolean | null }
): OrderPhaseInput {
  const isCookedFoodPickup =
    order.is_cooked_food_pickup ?? shouldUseCookedFoodConfirmModal(order);
  return {
    status: order.current_status,
    fulfillmentMethod: order.fulfillment_method,
    paymentTiming: order.payment_timing,
    paymentStatus: order.payment_status,
    paymentMethod: order.payment_method,
    assignedAgentId: order.assigned_agent_id,
    reconciliationStatus: order.reconciliation_status,
    isCookedFoodPickup,
    payAfterMerchantConfirm: order.pay_after_merchant_confirm,
    payAfterAgentAssigned: order.pay_after_agent_assigned,
    payAfterStoreWording:
      order.pay_after_merchant_confirm === true && !isCookedFoodOrderSnapshot(order),
    usesLegacyPin: extras?.usesLegacyPin ?? order.uses_legacy_pin,
    eatIn: order.eat_in === true && order.eat_in_unavailable !== true,
  };
}

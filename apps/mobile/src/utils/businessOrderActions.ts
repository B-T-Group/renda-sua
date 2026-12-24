import type { BusinessOrder } from '../types/business/orders';
import {
  businessCanPrintLabel,
  businessMayCancelDeferredUncollectedOrder,
  businessMayCancelOrder,
} from './businessOrderUtils';
import { isCarrierShipping } from './fulfillmentMethod';
import {
  isCookedFoodAwaitingClientPayment,
  isCookedFoodPayAfterPaid,
  isCookedFoodReadyFailEligible,
} from './cookedFoodOrder';
import { hasCashExceptionBlockingDeposit } from './depositResume';
import { isCashAtPickupOrder } from './cashAtPickup';

export type BusinessOrderActionId =
  | 'confirm'
  | 'completePreparation'
  | 'completeOrder'
  | 'completeCashPickup'
  | 'cancel'
  | 'manageRefunds'
  | 'reconcileCash'
  | 'generateOverwriteCode'
  | 'requestPickupPayment'
  | 'failPickup'
  | 'pickupFollowUp'
  | 'printLabel'
  | 'markShipped'
  | 'updateTracking';

export interface BusinessOrderAction {
  id: BusinessOrderActionId;
  labelKey: string;
  defaultLabel: string;
  destructive?: boolean;
  primary?: boolean;
}

/** Print label is hidden for now (no feature flag; flip this constant to bring it back). */
export const SHOW_PRINT_LABEL = false;

const DELEGATE_HIDDEN_ACTIONS = new Set<BusinessOrderActionId>([
  'reconcileCash',
  'manageRefunds',
  'generateOverwriteCode',
  'completeOrder',
  'printLabel',
]);

export function getBusinessOrderActions(
  order: BusinessOrder,
  options?: { mode?: 'owner' | 'delegate' }
): BusinessOrderAction[] {
  const mode = options?.mode ?? 'owner';
  if (isCarrierShipping(order.fulfillment_method)) {
    return filterDelegateActions(shippingOrderActions(order), mode);
  }
  return filterDelegateActions(standardOrderActions(order, mode), mode);
}

function filterDelegateActions(
  actions: BusinessOrderAction[],
  mode: 'owner' | 'delegate'
): BusinessOrderAction[] {
  return mode === 'delegate'
    ? actions.filter((a) => !DELEGATE_HIDDEN_ACTIONS.has(a.id))
    : actions;
}

function shippingOrderActions(order: BusinessOrder): BusinessOrderAction[] {
  const status = order.current_status;
  if (status === 'pending') return pendingShippingActions();
  if (status === 'confirmed' || status === 'preparing' || status === 'awaiting_shipment') {
    return readyToShipActions(order);
  }
  if (status === 'shipped' || status === 'in_delivery') {
    return shippedTrackingActions();
  }
  return [];
}

function pendingShippingActions(): BusinessOrderAction[] {
  return [
    { id: 'confirm', labelKey: 'orderActions.confirmOrder', defaultLabel: 'Confirm order', primary: true },
    { id: 'cancel', labelKey: 'orderActions.cancelShort', defaultLabel: 'Cancel', destructive: true },
  ];
}

function readyToShipActions(order: BusinessOrder): BusinessOrderAction[] {
  const actions: BusinessOrderAction[] = [
    {
      id: 'markShipped',
      labelKey: 'orders.shipping.markShipped',
      defaultLabel: 'Mark as shipped',
      primary: true,
    },
  ];
  if (businessMayCancelOrder(order)) {
    actions.push({
      id: 'cancel',
      labelKey: 'orderActions.cancelShort',
      defaultLabel: 'Cancel',
      destructive: true,
    });
  }
  return actions;
}

function shippedTrackingActions(): BusinessOrderAction[] {
  return [
    {
      id: 'updateTracking',
      labelKey: 'orders.shipping.updateTracking',
      defaultLabel: 'Update tracking',
      primary: true,
    },
  ];
}

function pickupPaymentNeedsCollection(order: BusinessOrder): boolean {
  if (order.pay_after_merchant_confirm === true) return false;
  return (
    order.fulfillment_method === 'pickup' &&
    order.payment_timing === 'pay_at_pickup' &&
    order.payment_status !== 'paid' &&
    order.payment_status !== 'authorized'
  );
}

function pushCancelIfAllowed(
  actions: BusinessOrderAction[],
  order: BusinessOrder
): void {
  if (!businessMayCancelOrder(order)) return;
  actions.push({
    id: 'cancel',
    labelKey: 'orderActions.cancelShort',
    defaultLabel: 'Cancel',
    destructive: true,
  });
}

function standardOrderActions(
  order: BusinessOrder,
  mode: 'owner' | 'delegate'
): BusinessOrderAction[] {
  const actions: BusinessOrderAction[] = [];

  if (
    mode === 'owner' &&
    order.reconciliation_status === 'pending_manual_reconciliation' &&
    !hasCashExceptionBlockingDeposit(order)
  ) {
    actions.push({
      id: 'reconcileCash',
      labelKey: 'business.orders.reconcileCash',
      defaultLabel: 'Reconcile cash exception',
      primary: true,
    });
  }

  switch (order.current_status) {
    case 'pending':
      actions.push(
        {
          id: 'confirm',
          labelKey: 'orderActions.confirmOrder',
          defaultLabel: 'Confirm order',
          primary: true,
        },
        {
          id: 'cancel',
          labelKey: 'orderActions.cancelShort',
          defaultLabel: 'Cancel',
          destructive: true,
        }
      );
      break;
    case 'confirmed':
      if (isCookedFoodAwaitingClientPayment(order)) {
        pushCancelIfAllowed(actions, order);
        break;
      }
      actions.push({
        id: 'completePreparation',
        labelKey: 'business.home.orders.cta.markReady',
        defaultLabel: 'Mark ready',
        primary: true,
      });
      pushCancelIfAllowed(actions, order);
      break;
    case 'preparing':
      if (isCookedFoodAwaitingClientPayment(order)) {
        pushCancelIfAllowed(actions, order);
        break;
      }
      actions.push({
        id: 'completePreparation',
        labelKey: 'business.home.orders.cta.markReady',
        defaultLabel: 'Mark ready',
        primary: true,
      });
      if (!isCookedFoodPayAfterPaid(order)) {
        pushCancelIfAllowed(actions, order);
      }
      break;
    case 'out_for_delivery':
    case 'awaiting_client_confirmation':
    case 'pending_auto_complete':
      if (mode === 'owner') {
        actions.push({
          id: 'generateOverwriteCode',
          labelKey: 'business.orders.generateOverwriteCode',
          defaultLabel: 'Generate overwrite code',
        });
      }
      break;
    case 'ready_for_pickup':
      if (order.fulfillment_method === 'pickup' && isCashAtPickupOrder(order)) {
        actions.push(
          {
            id: 'completeCashPickup',
            labelKey: 'cashAtPickup.merchant.completeCta',
            defaultLabel: 'Cash received — Complete order',
            primary: true,
          },
          {
            id: 'pickupFollowUp',
            labelKey: 'cashAtPickup.merchant.markNoShowCta',
            defaultLabel: 'Mark No-Show',
          }
        );
        break;
      }
      if (order.fulfillment_method === 'pickup') {
        actions.push({
          id: 'pickupFollowUp',
          labelKey: 'orderActions.pickupFollowUp',
          defaultLabel: 'Pickup follow-up',
          primary: true,
        });
        if (pickupPaymentNeedsCollection(order)) {
          actions.push({
            id: 'requestPickupPayment',
            labelKey: 'orderActions.requestPickupPayment',
            defaultLabel: 'Request pickup payment',
          });
        }
        break;
      }
      if (isCookedFoodReadyFailEligible(order)) {
        actions.push({
          id: 'failPickup',
          labelKey: 'orderActions.failPickup',
          defaultLabel: 'Mark pickup failed',
          destructive: true,
          primary: true,
        });
        break;
      }
      if (pickupPaymentNeedsCollection(order)) {
        actions.push({
          id: 'requestPickupPayment',
          labelKey: 'orderActions.requestPickupPayment',
          defaultLabel: 'Request pickup payment',
          primary: true,
        });
      }
      break;
    case 'delivered':
      if (mode === 'owner') {
        actions.push({
          id: 'completeOrder',
          labelKey: 'orderActions.completeShort',
          defaultLabel: 'Complete',
          primary: true,
        });
      }
      break;
    case 'complete':
      break;
    case 'refund_requested':
      if (mode === 'owner') {
        actions.push({
          id: 'manageRefunds',
          labelKey: 'orders.actions.openRefunds',
          defaultLabel: 'Manage refund request',
          primary: true,
        });
      }
      break;
    case 'failed':
    case 'cancelled':
      break;
    default:
      break;
  }

  const hasCancel = actions.some((a) => a.id === 'cancel');
  if (businessMayCancelDeferredUncollectedOrder(order) && !hasCancel) {
    actions.push({
      id: 'cancel',
      labelKey: 'orderActions.cancelShort',
      defaultLabel: 'Cancel',
      destructive: true,
    });
  }

  // TODO(print-label): hidden for now at Samuel's request (2026-12-12). Set to true to restore the Print label action.
  if (SHOW_PRINT_LABEL && mode === 'owner' && businessCanPrintLabel(order)) {
    actions.push({
      id: 'printLabel',
      labelKey: 'orderActions.printLabel',
      defaultLabel: 'Print label',
    });
  }

  return actions;
}

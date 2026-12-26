import { businessOrderItemsAmount, hasBusinessOrderItemsAmount } from '../../utils/businessOrderAmount';
import { resolveMerchantCashCollectAmount } from '../../utils/cashAtPickup';
import { useCallback, useRef, useState } from 'react';
import { formatMoney } from '../../utils/money';
import { InteractionManager } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { BusinessOrderActionBar } from './BusinessOrderActionBar';
import { BusinessOrderInlineActions } from './BusinessOrderInlineActions';
import { isReadyActionId } from '../../utils/readyAction';
import { BottomOverlaySnackbar } from '../feedback/BottomOverlaySnackbar';
import { ActionLoadingDialog } from '../feedback/ActionLoadingDialog';
import type { ActionLoadingKind } from '../feedback/actionLoadingKinds';
import { ConfirmActionDialog } from '../dialogs/ConfirmActionDialog';
import { SimpleMessageDialog } from '../dialogs/SimpleMessageDialog';
import { useBusinessOrderActions } from '../../hooks/business/useBusinessOrderActions';
import { useIsStripeRail } from '../../hooks/useIsStripeRail';
import type { BusinessOrder } from '../../types/business/orders';
import type { ConfirmOrderPayload } from '../../types/business/orders';
import {
  getBusinessOrderActions,
  type BusinessOrderActionId,
} from '../../utils/businessOrderActions';
import { BusinessCancelOrderDialog } from './BusinessCancelOrderDialog';
import { BusinessConfirmOrderDialog } from './BusinessConfirmOrderDialog';
import { CookedFoodConfirmOrderDialog } from './CookedFoodConfirmOrderDialog';
import { shouldUseGuidedConfirmModal } from '../../utils/cookedFoodOrder';
import { businessReadyConfirmMessage } from '../../utils/businessReadyConfirmCopy';
import { BusinessMarkShippedSheet } from './BusinessMarkShippedSheet';
import { BusinessPickupPaymentDialog } from './BusinessPickupPaymentDialog';
import { FailPickupSheet } from './FailPickupSheet';
import { PickupNoshowSheet } from './PickupNoshowSheet';
import { ReconcileCashDialog } from './ReconcileCashDialog';
import type { BusinessRootStackParamList } from '@/navigation/types';
import { resolveFirstOrderJourney } from '../../utils/firstOrderJourney';
import { trackFirstOrderReadyMarked } from '../../utils/firstOrderAnalytics';
import {
  shouldOpenMmPhoneGateOnConfirmError,
  orderNeedsMmPhoneBeforeConfirm,
} from '../../utils/orderMmPhoneGate';

function readyActionIcon(id: string, _labelKey: string): string | undefined {
  return id === 'completePreparation' ? 'check-circle' : undefined;
}

/** iOS freezes if a second Modal presents while another is still dismissing. */
function waitForModalDismiss(ms = 350): Promise<void> {
  return new Promise((resolve) => {
    InteractionManager.runAfterInteractions(() => {
      setTimeout(resolve, ms);
    });
  });
}

type Props = {
  order: BusinessOrder;
  /** May return the screen refresh promise; the blocking loader waits for it. */
  onSuccess?: () => void | Promise<unknown>;
  /** full: stacked full-width buttons (order card, details). inline: slim buttons for a list row. */
  variant?: 'full' | 'inline';
  /** inline only: also show Decline / Cancel next to the main action (tablets). */
  showSecondary?: boolean;
};

type PendingConfirm = {
  actionId: BusinessOrderActionId;
  title: string;
  message: string;
  confirmLabel: string;
  destructive?: boolean;
};

export function BusinessOrderRowActions({
  order,
  onSuccess,
  variant = 'full',
  showSecondary = false,
}: Props) {
  const { t } = useTranslation();
  const navigation = useNavigation<NativeStackNavigationProp<BusinessRootStackParamList>>();
  const { isStripeRail, isKnownMobileMoneyRail } = useIsStripeRail();
  const {
    actingId,
    snack,
    setSnack,
    confirmOrder,
    cancelOrder,
    runImmediateAction,
    requestPickupPayment,
    markShipped,
    updateTracking,
    reconcileCash,
    mode,
  } = useBusinessOrderActions(onSuccess);

  const acting = actingId === order.id;
  const actions = getBusinessOrderActions(order, { mode });

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [cookedConfirmOpen, setCookedConfirmOpen] = useState(false);
  const [mmPhoneGateOpen, setMmPhoneGateOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [pickupOpen, setPickupOpen] = useState(false);
  const [failPickupOpen, setFailPickupOpen] = useState(false);
  const [noshowOpen, setNoshowOpen] = useState(false);
  const [reconcileOpen, setReconcileOpen] = useState(false);
  const [shipOpen, setShipOpen] = useState(false);
  const [shipMode, setShipMode] = useState<'ship' | 'update'>('ship');
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);
  const [infoDialog, setInfoDialog] = useState<{ title: string; message: string } | null>(null);
  const [immediateKind, setImmediateKind] = useState<ActionLoadingKind | null>(null);
  // Synchronous guard: `acting` only flips after a re-render, so a fast double tap could submit twice.
  const confirmInFlightRef = useRef(false);

  const runAction = useCallback(
    async (actionId: BusinessOrderActionId) => {
      const result = await runImmediateAction(order, actionId);
      if (result === false) return false;
      if (typeof result === 'object' && result?.type === 'overwriteCode') {
        setInfoDialog({
          title: t('business.orders.overwriteCodeTitle', 'Overwrite code'),
          message:
            result.code ??
            t('business.orders.overwriteCodeBody', 'Share this code with the delivery agent.'),
        });
      } else if (typeof result === 'object' && result?.type === 'manageRefunds') {
        navigation.navigate('BusinessRefundsList');
      } else if (typeof result === 'object' && result?.type === 'printLabelHint') {
        setInfoDialog({
          title: t('business.orders.printLabelTitle', 'Shipping label'),
          message: t(
            'business.orders.printLabelWebHint',
            'Print shipping labels from the business dashboard on rendasua.com for now.'
          ),
        });
      }
      return true;
    },
    [navigation, order, runImmediateAction, t]
  );

  const openMmPhoneGate = useCallback(() => {
    setConfirmOpen(false);
    setCookedConfirmOpen(false);
    setMmPhoneGateOpen(true);
  }, []);

  const confirmOrderGuarded = useCallback(
    async (payload: ConfirmOrderPayload) => {
      try {
        return await confirmOrder(payload);
      } catch (e: unknown) {
        if (shouldOpenMmPhoneGateOnConfirmError(e, isStripeRail, order)) {
          openMmPhoneGate();
        }
        throw e;
      }
    },
    [confirmOrder, openMmPhoneGate]
  );

  const handlePress = useCallback(
    (actionId: BusinessOrderActionId, destructive?: boolean) => {
      if (actionId === 'confirm') {
        if (
          orderNeedsMmPhoneBeforeConfirm(
            order,
            isStripeRail,
            isKnownMobileMoneyRail
          )
        ) {
          openMmPhoneGate();
          return;
        }
        if (shouldUseGuidedConfirmModal(order)) {
          setCookedConfirmOpen(true);
        } else {
          setConfirmOpen(true);
        }
        return;
      }
      if (actionId === 'cancel') {
        setCancelOpen(true);
        return;
      }
      if (actionId === 'reconcileCash') {
        setReconcileOpen(true);
        return;
      }
      if (actionId === 'requestPickupPayment') {
        setPickupOpen(true);
        return;
      }
      if (actionId === 'failPickup') {
        setFailPickupOpen(true);
        return;
      }
      if (actionId === 'pickupFollowUp') {
        setNoshowOpen(true);
        return;
      }
      if (actionId === 'manageRefunds') {
        navigation.navigate('BusinessRefundsList');
        return;
      }
      if (actionId === 'markShipped') {
        setShipMode('ship');
        setShipOpen(true);
        return;
      }
      if (actionId === 'updateTracking') {
        setShipMode('update');
        setShipOpen(true);
        return;
      }
      if (actionId === 'completePreparation') {
        setPendingConfirm({
          actionId,
          title: t('business.orders.readyConfirmTitle', 'Mark ready for pickup?'),
          message: businessReadyConfirmMessage(
            order,
            t,
            'Rendasua will start looking for a delivery agent to pick up this order from your location.'
          ),
          confirmLabel: t('business.home.orders.cta.markReady', 'Mark ready'),
        });
        return;
      }
      if (actionId === 'completeCashPickup') {
        const amount = formatMoney(resolveMerchantCashCollectAmount(order), order.currency);
        setPendingConfirm({
          actionId,
          title: t('cashAtPickup.merchant.confirmModalTitle', 'Confirm cash received'),
          message: t(
            'cashAtPickup.merchant.confirmModalBody',
            'Confirm you received {{amount}} in cash from the customer to complete this order (0% commission).',
            { amount }
          ),
          confirmLabel: t('cashAtPickup.merchant.confirmModalAction', 'Confirm & Complete'),
        });
        return;
      }
      if (actionId === 'completeOrder') {
        setPendingConfirm({
          actionId,
          title: t('orders.actions.completeOrder', 'Complete Order'),
          message: t(
            'orders.confirmCompleteMessage',
            'Mark this order as complete?'
          ),
          confirmLabel: t('orders.actions.completeOrder', 'Complete Order'),
        });
        return;
      }
      void runAction(actionId);
    },
    [isStripeRail, navigation, openMmPhoneGate, order, runAction, t]
  );

  const handleConfirmPending = useCallback(async () => {
    if (!pendingConfirm || acting || confirmInFlightRef.current) return;
    confirmInFlightRef.current = true;
    const { actionId } = pendingConfirm;
    // Dismiss confirm first; presenting ActionLoadingDialog in the same frame
    // freezes iOS ("presentation is in progress").
    setPendingConfirm(null);
    const loaderKind: ActionLoadingKind | null =
      actionId === 'completePreparation'
        ? 'ready_for_pickup'
        : actionId === 'completeCashPickup'
          ? 'complete_cash_pickup'
          : null;
    if (loaderKind) {
      await waitForModalDismiss();
      setImmediateKind(loaderKind);
    }
    try {
      const ok = await runAction(actionId);
      if (ok && actionId === 'completePreparation') {
        const journey = resolveFirstOrderJourney({
          order,
          businessId: order.business_id,
        });
        if (journey.showJourney) {
          trackFirstOrderReadyMarked({ order_id: order.id });
        }
      }
    } finally {
      // Cleared only after the mutation and the screen refresh have both settled.
      setImmediateKind(null);
      confirmInFlightRef.current = false;
    }
  }, [acting, order, pendingConfirm, runAction]);

  if (actions.length === 0) return null;

  const inline = variant === 'inline';
  const inlineLabel = (a: (typeof actions)[number]): string => {
    if (a.id === 'confirm') return t('business.home.orders.cta.accept', 'Accept');
    if (a.id === 'cancel' && order.current_status === 'pending') {
      return t('business.home.orders.card.decline', 'Decline');
    }
    return t(a.labelKey, a.defaultLabel);
  };
  const barActions = actions.map((a) => ({
    id: a.id,
    label: inline ? inlineLabel(a) : t(a.labelKey, a.defaultLabel),
    icon: inline ? undefined : readyActionIcon(a.id, a.labelKey),
    destructive: a.destructive,
    primary: a.primary,
    tone: isReadyActionId(a.id) ? ('ready' as const) : undefined,
    loading: acting,
    disabled: acting,
  }));
  const onBarPress = (id: string) => {
    const action = actions.find((a) => a.id === id);
    if (action) void handlePress(action.id, action.destructive);
  };

  return (
    <>
      {inline ? (
        <BusinessOrderInlineActions
          actions={barActions}
          showSecondary={showSecondary}
          testIDPrefix={'order-row-' + order.id}
          onActionPress={onBarPress}
        />
      ) : (
        <BusinessOrderActionBar actions={barActions} onActionPress={onBarPress} />
      )}

      <ConfirmActionDialog
        visible={!!pendingConfirm}
        title={pendingConfirm?.title ?? ''}
        message={pendingConfirm?.message ?? ''}
        cancelLabel={t('common.cancel', 'Cancel')}
        confirmLabel={pendingConfirm?.confirmLabel ?? t('common.confirm', 'Confirm')}
        loading={acting}
        destructive={pendingConfirm?.destructive}
        onDismiss={() => !acting && setPendingConfirm(null)}
        onConfirm={handleConfirmPending}
      />

      <SimpleMessageDialog
        visible={!!infoDialog}
        title={infoDialog?.title ?? ''}
        message={infoDialog?.message ?? ''}
        dismissLabel={t('common.ok', 'OK')}
        onDismiss={() => setInfoDialog(null)}
      />

      <ConfirmActionDialog
        visible={mmPhoneGateOpen}
        title={t(
          'mobilePaymentPhone.confirmCta',
          'Confirm mobile money number'
        )}
        message={t(
          'orders.confirmRequiresMmPhone',
          'Confirm that your mobile money number can receive payments before accepting this order.'
        )}
        cancelLabel={t('common.cancel', 'Cancel')}
        confirmLabel={t(
          'mobilePaymentPhone.confirmCta',
          'Confirm mobile money number'
        )}
        actionsLayout="stacked"
        onDismiss={() => setMmPhoneGateOpen(false)}
        onConfirm={() => {
          setMmPhoneGateOpen(false);
          navigation.navigate('BusinessLocationsList');
        }}
      />

      <BusinessConfirmOrderDialog
        visible={confirmOpen}
        order={order}
        onDismiss={() => setConfirmOpen(false)}
        onConfirm={confirmOrderGuarded}
      />
      <CookedFoodConfirmOrderDialog
        visible={cookedConfirmOpen}
        order={order}
        onDismiss={() => setCookedConfirmOpen(false)}
        onConfirm={confirmOrderGuarded}
      />
      <BusinessMarkShippedSheet
        visible={shipOpen}
        mode={shipMode}
        initialTracking={order.shipping_tracking_number ?? ''}
        initialCarrier={order.shipping_carrier ?? ''}
        busy={acting}
        onDismiss={() => !acting && setShipOpen(false)}
        onSubmit={async (fields) => {
          if (shipMode === 'update') {
            await updateTracking(order.id, {
              tracking_number: fields.tracking_number ?? '',
              carrier: fields.carrier,
            });
          } else {
            await markShipped(order.id, fields);
          }
          setShipOpen(false);
        }}
      />
      <BusinessCancelOrderDialog
        visible={cancelOpen}
        order={order}
        onDismiss={() => setCancelOpen(false)}
        onSubmit={(payload) => cancelOrder(order, payload)}
      />
      <BusinessPickupPaymentDialog
        visible={pickupOpen}
        order={order}
        onDismiss={() => setPickupOpen(false)}
        loading={acting}
        onSubmit={(phone) => requestPickupPayment(order.id, phone)}
        onSuccess={(phone) => {
          setPickupOpen(false);
          navigation.navigate('BusinessPickupPaymentAwaiting', {
            orderId: order.id,
            phoneE164: phone,
            orderNumber: order.order_number ?? undefined,
            amount: hasBusinessOrderItemsAmount(order)
              ? ` · ${formatMoney(businessOrderItemsAmount(order), order.currency)}`
              : undefined,
          });
        }}
      />
      <FailPickupSheet
        visible={failPickupOpen}
        order={order}
        onDismiss={() => setFailPickupOpen(false)}
        onSuccess={() => {
          setFailPickupOpen(false);
          onSuccess?.();
        }}
      />
      <PickupNoshowSheet
        visible={noshowOpen}
        order={order}
        onDismiss={() => setNoshowOpen(false)}
        onSuccess={async () => {
          try {
            await onSuccess?.();
          } finally {
            setNoshowOpen(false);
          }
        }}
      />
      <ReconcileCashDialog
        visible={reconcileOpen}
        itemCountry={order.business_location?.address?.country}
        onDismiss={() => setReconcileOpen(false)}
        loading={acting}
        onSubmit={(phone, reference, notes) => reconcileCash(order.id, phone, reference, notes)}
      />

      <BottomOverlaySnackbar visible={!!snack} onDismiss={() => setSnack(null)} duration={4000}>
        {snack}
      </BottomOverlaySnackbar>

      <ActionLoadingDialog
        // Driven by the kind alone so the blocker also covers the refresh after the mutation.
        visible={!!immediateKind}
        action={immediateKind ?? 'generic_update'}
      />
    </>
  );
}

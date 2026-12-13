import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useBackendOrders } from './useBackendOrders';
import type { OrderData } from './useOrderById';
import { useApiClient } from './useApiClient';
import { useIsStripeRail } from './useIsStripeRail';
import { useUserProfileContext } from '../contexts/UserProfileContext';
import { useBusinessOrdersLiveRevision } from './useBusinessOrdersLive';
import { withOrdersApiPrefix } from '../contexts/OrdersApiPrefixContext';
import {
  incomingInterruptSecondsLeft,
  incomingWaitingCount,
  isActionableIncomingOrder,
  nextIncomingOrderId,
  pendingAcceptanceQueue,
  readIncomingInterruptPayload,
  shouldKeepVisibleIncomingOrder,
  resolveIncomingInterruptDeadline,
  shouldOpenIncomingInterrupt,
} from '../utils/incomingOrderInterrupt';
import { shouldUseGuidedConfirmModal } from '../utils/cookedFoodOrder';
import {
  isMmPhoneUnconfirmedError,
  MOBILE_MONEY_PHONE_UNCONFIRMED,
  orderNeedsMmPhoneBeforeConfirm,
} from '../utils/orderMmPhoneGate';
import type { MobilePaymentPhone } from './useMobilePaymentPhones';
import type {
  ConfirmOrderData,
  OrderStatusChangeResponse,
} from './useBackendOrders';

const POLL_MS = 15_000;
const BUSY_SNOOZE_MS = 15 * 60 * 1000;

type InterruptUiState =
  | 'idle'
  | 'loading'
  | 'active'
  | 'confirming'
  | 'busy'
  | 'error';

type IncomingOrderInterruptContextValue = {
  isBusinessPersona: boolean;
  visible: boolean;
  order: OrderData | null;
  uiState: InterruptUiState;
  message: string | null;
  secondsLeft: number | null;
  waitingCount: number;
  showDeclineDialog: boolean;
  cookedFoodConfirmOpen: boolean;
  closeCookedFoodConfirm: () => void;
  mmPhoneModalOpen: boolean;
  closeMmPhoneConfirm: () => void;
  completeMmPhoneConfirm: (phone: MobilePaymentPhone) => Promise<void>;
  refreshPending: () => Promise<void>;
  dismiss: () => void;
  openDeclineDialog: () => void;
  closeDeclineDialog: () => void;
  onDeclineSuccess: () => void;
  confirm: () => Promise<void>;
  confirmWithData: (data: ConfirmOrderData) => Promise<OrderStatusChangeResponse>;
  markBusy: () => Promise<void>;
};

const IncomingOrderInterruptContext =
  createContext<IncomingOrderInterruptContextValue | null>(null);

export function IncomingOrderInterruptProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const apiClient = useApiClient();
  const { userType, isDelegationContext } = useUserProfileContext();
  const isBusinessPersona = userType === 'business';
  // Guests and non-business personas must not hit /stripe-connect/status.
  const { isStripeRail, isKnownMobileMoneyRail } =
    useIsStripeRail(isBusinessPersona);
  const { confirmOrder, markBusy } = useBackendOrders();
  const [visible, setVisible] = useState(false);
  const [order, setOrder] = useState<OrderData | null>(null);
  const [uiState, setUiState] = useState<InterruptUiState>('idle');
  const [message, setMessage] = useState<string | null>(null);
  const [showDeclineDialog, setShowDeclineDialog] = useState(false);
  const [cookedFoodConfirmOpen, setCookedFoodConfirmOpen] = useState(false);
  const [mmPhoneModalOpen, setMmPhoneModalOpen] = useState(false);
  const [waitingCount, setWaitingCount] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const loadEpochRef = useRef(0);
  const liveRevision = useBusinessOrdersLiveRevision();
  const seenLiveRevision = useRef(liveRevision);
  const snoozedUntilRef = useRef<Record<string, number>>({});
  const interruptEnabled = isBusinessPersona || isDelegationContext;
  const ordersPrefix = isDelegationContext ? '/delegate' : '';

  const orderPath = useCallback(
    (path: string) => withOrdersApiPrefix(ordersPrefix, path),
    [ordersPrefix]
  );

  const clearVisibleState = useCallback(() => {
    loadEpochRef.current += 1;
    setVisible(false);
    setOrder(null);
    setUiState('idle');
    setMessage(null);
    setShowDeclineDialog(false);
    setCookedFoodConfirmOpen(false);
    setMmPhoneModalOpen(false);
    setWaitingCount(0);
  }, []);

  const openMmPhoneConfirm = useCallback(() => {
    setCookedFoodConfirmOpen(false);
    setMmPhoneModalOpen(true);
    setUiState('active');
    setMessage(
      'Confirm that your mobile money number can receive payments before accepting this order.'
    );
  }, []);

  const closeMmPhoneConfirm = useCallback(() => {
    setMmPhoneModalOpen(false);
  }, []);

  const completeMmPhoneConfirm = useCallback(
    async (phone: MobilePaymentPhone) => {
      if (phone.is_verified && order?.business_location_id && apiClient) {
        try {
          await apiClient.patch(
            `/business-items/locations/${order.business_location_id}`,
            { mobile_payment_phone_id: phone.id }
          );
        } catch {
          // Phone is verified; location link can be fixed on Locations.
        }
      }
      setMmPhoneModalOpen(false);
      if (order && phone.is_verified && order.business_location) {
        setOrder({
          ...order,
          business_location: {
            ...order.business_location,
            mobile_payment_phone: { is_verified: true },
          },
        });
      }
      setMessage(
        'Mobile money number confirmed. You can accept the order now.'
      );
    },
    [apiClient, order]
  );

  const isSnoozed = useCallback((orderId: string) => {
    const until = snoozedUntilRef.current[orderId];
    if (!until) return false;
    if (Date.now() >= until) {
      delete snoozedUntilRef.current[orderId];
      return false;
    }
    return true;
  }, []);

  const loadOrder = useCallback(
    async (orderId: string) => {
      if (!apiClient || !interruptEnabled || isSnoozed(orderId)) return;
      const epoch = loadEpochRef.current + 1;
      loadEpochRef.current = epoch;
      setVisible(true);
      setUiState('loading');
      setMessage(null);
      try {
        const response = await apiClient.get<{ success: boolean; order: OrderData }>(
          orderPath(`/orders/${orderId}`)
        );
        const nextOrder = response.data?.order ?? null;
        if (epoch !== loadEpochRef.current) return;
        if (!isActionableIncomingOrder(nextOrder)) {
          clearVisibleState();
          return;
        }
        setOrder(nextOrder);
        setUiState('active');
      } catch (error: any) {
        if (epoch !== loadEpochRef.current) return;
        setUiState('error');
        setMessage(
          error?.response?.data?.message ||
            error?.response?.data?.error ||
            error?.message ||
            'Could not load the incoming order.'
        );
      }
    },
    [apiClient, clearVisibleState, interruptEnabled, isSnoozed, orderPath]
  );

  const refreshPending = useCallback(async () => {
    if (!apiClient || !interruptEnabled) return;
    try {
      const response = await apiClient.get<{
        active: boolean;
        order: { id: string } | null;
        queue?: Array<{ id: string }> | null;
      }>(orderPath('/orders/acceptance/pending'));
      const queue = pendingAcceptanceQueue(response.data ?? {});
      const shownId = visible && order?.id ? order.id : null;
      if (shouldKeepVisibleIncomingOrder(queue, shownId) && shownId) {
        setWaitingCount(incomingWaitingCount(queue, shownId, isSnoozed));
        return;
      }
      const nextId = nextIncomingOrderId(queue, isSnoozed);
      if (!nextId) {
        setWaitingCount(0);
        if (visible) clearVisibleState();
        return;
      }
      setWaitingCount(incomingWaitingCount(queue, nextId, isSnoozed));
      await loadOrder(nextId);
    } catch {
      // no-op
    }
  }, [
    apiClient,
    clearVisibleState,
    interruptEnabled,
    isSnoozed,
    loadOrder,
    order,
    orderPath,
    visible,
  ]);

  useEffect(() => {
    if (!interruptEnabled) return;
    if (liveRevision === seenLiveRevision.current) return;
    seenLiveRevision.current = liveRevision;
    void refreshPending();
  }, [interruptEnabled, liveRevision, refreshPending]);

  useEffect(() => {
    if (!interruptEnabled) {
      clearVisibleState();
      return;
    }
    void refreshPending();
    const intervalId = window.setInterval(() => {
      void refreshPending();
    }, POLL_MS);
    return () => window.clearInterval(intervalId);
  }, [clearVisibleState, interruptEnabled, refreshPending]);

  useEffect(() => {
    if (!interruptEnabled) return undefined;
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void refreshPending();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [interruptEnabled, refreshPending]);

  useEffect(() => {
    if (!interruptEnabled || !('serviceWorker' in navigator)) return undefined;
    const handleMessage = (event: MessageEvent) => {
      const payload = readIncomingInterruptPayload(event);
      if (!shouldOpenIncomingInterrupt(payload.eventName)) return;
      void refreshPending();
    };
    navigator.serviceWorker.addEventListener('message', handleMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', handleMessage);
    };
  }, [interruptEnabled, refreshPending]);

  useEffect(() => {
    if (!visible || uiState !== 'active') return undefined;
    const intervalId = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(intervalId);
  }, [uiState, visible]);

  const dismiss = useCallback(() => {
    if (order?.id) {
      snoozedUntilRef.current[order.id] = Date.now() + BUSY_SNOOZE_MS;
    }
    clearVisibleState();
  }, [clearVisibleState, order]);

  const openDeclineDialog = useCallback(() => {
    setShowDeclineDialog(true);
  }, []);

  const closeDeclineDialog = useCallback(() => {
    setShowDeclineDialog(false);
  }, []);

  const onDeclineSuccess = useCallback(() => {
    clearVisibleState();
  }, [clearVisibleState]);

  const confirmWithData = useCallback(
    async (data: ConfirmOrderData): Promise<OrderStatusChangeResponse> => {
      if (!isActionableIncomingOrder(order) || !apiClient) {
        throw new Error('No order to confirm');
      }
      setUiState('confirming');
      setMessage(null);
      try {
        let result: OrderStatusChangeResponse;
        if (isDelegationContext) {
          const response = await apiClient.post<OrderStatusChangeResponse>(
            orderPath('/orders/confirm'),
            data
          );
          if (!response.data.success) {
            const fail = new Error(
              response.data.message || 'Could not confirm the order.'
            ) as Error & { code?: string };
            const code = (response.data as { error?: string }).error;
            if (
              typeof code === 'string' &&
              /^[A-Z][A-Z0-9_]+$/.test(code)
            ) {
              fail.code = code;
            }
            throw fail;
          }
          result = response.data;
        } else {
          result = await confirmOrder(data);
        }
        if (!result.pay_after_merchant_confirm) {
          clearVisibleState();
        }
        return result;
      } catch (error: any) {
        setUiState('active');
        const code =
          typeof error?.response?.data?.error === 'string' &&
          /^[A-Z][A-Z0-9_]+$/.test(error.response.data.error)
            ? error.response.data.error
            : error?.code;
        if (
          !isStripeRail &&
          (code === MOBILE_MONEY_PHONE_UNCONFIRMED ||
            isMmPhoneUnconfirmedError(error))
        ) {
          openMmPhoneConfirm();
          const wrapped = new Error(
            error?.response?.data?.message ||
              error?.message ||
              'Confirm that your mobile money number can receive payments before accepting this order.'
          ) as Error & { code?: string };
          wrapped.code = MOBILE_MONEY_PHONE_UNCONFIRMED;
          throw wrapped;
        }
        setMessage(error?.message || 'Could not confirm the order.');
        throw error;
      } finally {
        setUiState((prev) => (prev === 'confirming' ? 'active' : prev));
      }
    },
    [
      apiClient,
      clearVisibleState,
      confirmOrder,
      isDelegationContext,
      isStripeRail,
      openMmPhoneConfirm,
      order,
      orderPath,
    ]
  );

  const confirm = useCallback(async () => {
    if (!isActionableIncomingOrder(order) || !apiClient) return;
    if (orderNeedsMmPhoneBeforeConfirm(order, isStripeRail, isKnownMobileMoneyRail)) {
      openMmPhoneConfirm();
      return;
    }
    if (shouldUseGuidedConfirmModal(order)) {
      setCookedFoodConfirmOpen(true);
      return;
    }
    setUiState('confirming');
    setMessage(null);
    const body: ConfirmOrderData = {
      orderId: order.id,
      ...(order.delivery_time_windows?.[0]?.id
        ? { delivery_time_window_id: order.delivery_time_windows[0].id }
        : {}),
    };
    try {
      await confirmWithData(body);
    } catch {
      // message / phone modal set in confirmWithData
    }
  }, [
    apiClient,
    confirmWithData,
    isStripeRail,
    isKnownMobileMoneyRail,
    openMmPhoneConfirm,
    order,
  ]);

  const closeCookedFoodConfirm = useCallback(() => {
    setCookedFoodConfirmOpen(false);
  }, []);

  const markOrderBusy = useCallback(async () => {
    if (!isActionableIncomingOrder(order) || !apiClient) return;
    setUiState('busy');
    setMessage(null);
    try {
      let snoozeUntil: string | undefined;
      if (isDelegationContext) {
        const response = await apiClient.post<{
          success: boolean;
          snoozeUntil?: string;
          message?: string;
        }>(orderPath('/orders/busy'), { orderId: order.id });
        if (!response.data.success) {
          throw new Error(
            response.data.message || 'Could not mark this order as busy.'
          );
        }
        snoozeUntil = response.data.snoozeUntil;
      } else {
        const result = await markBusy({ orderId: order.id });
        snoozeUntil = result.snoozeUntil;
      }
      snoozedUntilRef.current[order.id] = Number.isFinite(
        Date.parse(snoozeUntil || '')
      )
        ? Date.parse(snoozeUntil || '')
        : Date.now() + BUSY_SNOOZE_MS;
      clearVisibleState();
    } catch (error: any) {
      setUiState('active');
      setMessage(error?.message || 'Could not mark this order as busy.');
    }
  }, [
    apiClient,
    clearVisibleState,
    isDelegationContext,
    markBusy,
    order,
    orderPath,
  ]);

  const value = useMemo<IncomingOrderInterruptContextValue>(
    () => ({
      isBusinessPersona,
      visible,
      order,
      uiState,
      message,
      secondsLeft: incomingInterruptSecondsLeft(
        resolveIncomingInterruptDeadline(order),
        nowMs
      ),
      waitingCount,
      showDeclineDialog,
      cookedFoodConfirmOpen,
      closeCookedFoodConfirm,
      mmPhoneModalOpen,
      closeMmPhoneConfirm,
      completeMmPhoneConfirm,
      refreshPending,
      dismiss,
      openDeclineDialog,
      closeDeclineDialog,
      onDeclineSuccess,
      confirm,
      confirmWithData,
      markBusy: markOrderBusy,
    }),
    [
      closeCookedFoodConfirm,
      closeDeclineDialog,
      closeMmPhoneConfirm,
      completeMmPhoneConfirm,
      confirm,
      confirmWithData,
      cookedFoodConfirmOpen,
      dismiss,
      isBusinessPersona,
      markOrderBusy,
      message,
      mmPhoneModalOpen,
      nowMs,
      onDeclineSuccess,
      openDeclineDialog,
      order,
      refreshPending,
      showDeclineDialog,
      uiState,
      visible,
      waitingCount,
    ]
  );

  return (
    <IncomingOrderInterruptContext.Provider value={value}>
      {children}
    </IncomingOrderInterruptContext.Provider>
  );
}

export function useIncomingOrderInterrupt() {
  const value = useContext(IncomingOrderInterruptContext);
  if (!value) {
    throw new Error('useIncomingOrderInterrupt must be used inside its provider');
  }
  return value;
}

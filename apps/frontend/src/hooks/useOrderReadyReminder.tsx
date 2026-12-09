import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useUserProfileContext } from '../contexts/UserProfileContext';
import {
  classifyReadyReminderStatus,
  parseReadyReminderMessage,
  readyReminderKey,
  type OrderReadyReminderPayload,
} from '../utils/orderReadyReminder';
import { useApiClient } from './useApiClient';
import type { OrderData } from './useOrderById';

export type OrderReadyReminderUiState =
  | 'checking'
  | 'ask'
  | 'submitting'
  | 'done'
  | 'already_ready'
  | 'closed'
  | 'not_ready_to_mark'
  | 'error';

type OrderReadyReminderContextValue = {
  visible: boolean;
  payload: OrderReadyReminderPayload | null;
  order: OrderData | null;
  uiState: OrderReadyReminderUiState;
  /** The Yes call failed; `error` is the server's message when it sent one. */
  failed: boolean;
  error: string | null;
  confirmReady: () => Promise<void>;
  /** "Not yet" and the close button: just close. */
  dismiss: () => void;
  viewOrder: () => void;
};

const OrderReadyReminderContext =
  createContext<OrderReadyReminderContextValue | null>(null);

const ORDER_PATH = /^\/(delegate\/)?orders\/([0-9a-f-]{36})/i;

function errorText(error: unknown, fallback: string): string {
  const e = error as {
    response?: { data?: { message?: string; error?: string } };
    message?: string;
  };
  return (
    e?.response?.data?.message || e?.response?.data?.error || e?.message || fallback
  );
}

/**
 * "Is order N ready?" dialog for scheduled orders (T-30 / T-15 reminder push).
 * Opens from the service worker message (push while the app is open, or a
 * notification click) or from `?readyReminder=1` on the order page (click with
 * no window open). Yes marks the order ready with the endpoint the order page
 * uses; Not yet only closes. One order read when the dialog opens.
 */
export function OrderReadyReminderProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const apiClient = useApiClient();
  const navigate = useNavigate();
  const location = useLocation();
  const { userType, isDelegationContext } = useUserProfileContext();
  const [payload, setPayload] = useState<OrderReadyReminderPayload | null>(null);
  const [order, setOrder] = useState<OrderData | null>(null);
  const [uiState, setUiState] = useState<OrderReadyReminderUiState>('checking');
  const [error, setError] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const closedKeys = useRef(new Set<string>());
  const shownKey = useRef<string | null>(null);
  const epoch = useRef(0);
  const enabled = userType === 'business' || isDelegationContext;

  const canActFor = useCallback(
    (p: OrderReadyReminderPayload) =>
      p.delegate ? isDelegationContext : userType === 'business' && !isDelegationContext,
    [isDelegationContext, userType]
  );

  const prefix = (p: OrderReadyReminderPayload) => (p.delegate ? '/delegate' : '');

  const clear = useCallback(() => {
    epoch.current += 1;
    shownKey.current = null;
    setPayload(null);
    setOrder(null);
    setUiState('checking');
    setError(null);
    setFailed(false);
  }, []);

  const dismiss = useCallback(() => {
    if (payload) {
      closedKeys.current.add(readyReminderKey(payload.orderId, payload.reminderKind));
    }
    clear();
    if (location.search.includes('readyReminder=')) {
      const params = new URLSearchParams(location.search);
      params.delete('readyReminder');
      const next = params.toString();
      navigate(
        { pathname: location.pathname, search: next ? `?${next}` : '' },
        { replace: true }
      );
    }
  }, [clear, location.pathname, location.search, navigate, payload]);

  const open = useCallback(
    (next: OrderReadyReminderPayload, fromClick: boolean) => {
      if (!enabled || !canActFor(next)) return;
      const key = readyReminderKey(next.orderId, next.reminderKind);
      if (!fromClick && closedKeys.current.has(key)) return;
      if (fromClick) closedKeys.current.delete(key);
      // Already showing this exact reminder (e.g. the URL param re-read): keep its state.
      if (shownKey.current === key) return;
      shownKey.current = key;
      setPayload(next);
      setOrder(null);
      setUiState('checking');
      setError(null);
      setFailed(false);
    },
    [canActFor, enabled]
  );

  // Service worker: push received (no click) and notification click with a window open.
  useEffect(() => {
    if (!enabled || !('serviceWorker' in navigator)) return undefined;
    const handleMessage = (event: MessageEvent) => {
      if (event.data?.type !== 'order-ready-reminder') return;
      const parsed = parseReadyReminderMessage(event.data);
      if (parsed) open(parsed, event.data?.fromClick === true);
    };
    navigator.serviceWorker.addEventListener('message', handleMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', handleMessage);
    };
  }, [enabled, open]);

  // Notification click with no window open: the SW opens the order page with ?readyReminder=1.
  useEffect(() => {
    if (!enabled) return;
    const match = location.pathname.match(ORDER_PATH);
    const params = new URLSearchParams(location.search);
    if (!match?.[2] || !params.get('readyReminder')) return;
    const kind = Number(params.get('readyReminder'));
    open(
      {
        orderId: match[2],
        orderNumber: '',
        itemName: '',
        itemCount: 0,
        pickupAt: null,
        reminderKind: kind === 15 || kind === 30 ? kind : null,
        delegate: !!match[1],
      },
      true
    );
  }, [enabled, location.pathname, location.search, open]);

  const orderId = payload?.orderId ?? null;
  const delegate = payload?.delegate ?? false;
  const reminderKind = payload?.reminderKind ?? null;

  // One status read per opened reminder: catches an order that is already ready or cancelled.
  useEffect(() => {
    if (!orderId || !apiClient) return undefined;
    const mine = ++epoch.current;
    const base = delegate ? '/delegate' : '';
    void apiClient
      .get<{ success: boolean; order: OrderData }>(`${base}/orders/${orderId}`)
      .then((res) => {
        if (mine !== epoch.current) return;
        const loaded = res.data?.order ?? null;
        setOrder(loaded);
        const state = classifyReadyReminderStatus(loaded?.current_status);
        setUiState(state === 'actionable' ? 'ask' : state);
      })
      .catch(() => {
        // Could not read the order: still let the business answer; the server decides.
        if (mine === epoch.current) setUiState('ask');
      });
    return () => {
      epoch.current += 1;
    };
  }, [apiClient, delegate, orderId, reminderKind]);

  const confirmReady = useCallback(async () => {
    if (!payload || !apiClient || uiState === 'submitting') return;
    const mine = epoch.current;
    setUiState('submitting');
    setError(null);
    setFailed(false);
    try {
      const res = await apiClient.post<{ success?: boolean; message?: string }>(
        `${prefix(payload)}/orders/complete_preparation`,
        { orderId: payload.orderId }
      );
      if (res.data?.success === false) {
        throw new Error(res.data.message || 'Failed to complete order preparation');
      }
      if (mine === epoch.current) setUiState('done');
    } catch (e: unknown) {
      if (mine !== epoch.current) return;
      setUiState('ask');
      setFailed(true);
      setError(errorText(e, '') || null);
    }
  }, [apiClient, payload, uiState]);

  const viewOrder = useCallback(() => {
    const target = payload;
    dismiss();
    if (target) navigate(`${prefix(target)}/orders/${target.orderId}`);
  }, [dismiss, navigate, payload]);

  const value = useMemo<OrderReadyReminderContextValue>(
    () => ({
      visible: !!payload,
      payload,
      order,
      uiState,
      failed,
      error,
      confirmReady,
      dismiss,
      viewOrder,
    }),
    [confirmReady, dismiss, error, failed, order, payload, uiState, viewOrder]
  );

  return (
    <OrderReadyReminderContext.Provider value={value}>
      {children}
    </OrderReadyReminderContext.Provider>
  );
}

export function useOrderReadyReminder() {
  const value = useContext(OrderReadyReminderContext);
  if (!value) {
    throw new Error(
      'useOrderReadyReminder must be used inside OrderReadyReminderProvider'
    );
  }
  return value;
}

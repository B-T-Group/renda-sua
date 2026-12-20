import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { CommonActions } from '@react-navigation/native';
import { loadExpoNotifications } from '../services/expoNotificationsLoader';
import { rootNavigationRef } from '../navigation/rootNavigationRef';
import { useStore } from '../stores/RootStore';
import { boostIdFromNotificationPayload } from '../utils/boostNotification';

let pendingBoostId: string | null = null;
/** Response identifiers already handled, so a tap (live or cold start) never opens twice. */
const handledResponseIds = new Set<string>();
const MAX_HANDLED_IDS = 50;

function markHandled(id: string | undefined): boolean {
  if (!id) return true;
  if (handledResponseIds.has(id)) return false;
  handledResponseIds.add(id);
  if (handledResponseIds.size > MAX_HANDLED_IDS) {
    const first = handledResponseIds.values().next().value;
    if (first) handledResponseIds.delete(first);
  }
  return true;
}

function navigateToBoost(boostId: string): boolean {
  if (!rootNavigationRef.isReady()) return false;
  const routeNames = rootNavigationRef.getRootState()?.routeNames ?? [];
  if (!routeNames.includes('BusinessBoostDetail')) return false;
  rootNavigationRef.dispatch(
    CommonActions.navigate({ name: 'BusinessBoostDetail', params: { boostId } })
  );
  return true;
}

function navigateWhenReady(boostId: string, maxAttempts = 24): void {
  let attempts = 0;
  const tryNavigate = () => {
    attempts += 1;
    if (navigateToBoost(boostId)) {
      if (pendingBoostId === boostId) pendingBoostId = null;
      return;
    }
    if (attempts < maxAttempts) setTimeout(tryNavigate, 250);
    else pendingBoostId = boostId;
  };
  tryNavigate();
}

type NotificationResponseLike = {
  notification: {
    request: { identifier?: string; content: { data?: unknown } };
  };
};

/**
 * Opens BusinessBoostDetail when the user taps a boost push
 * (boost approved, or a boost gifted by Rendasua). Switches to the business persona when needed.
 */
export function useNotificationOpenedBoostNavigation(navReady: boolean): void {
  const { auth, persona } = useStore();
  const handledInitialResponse = useRef(false);
  const [notificationsMod, setNotificationsMod] = useState<Awaited<
    ReturnType<typeof loadExpoNotifications>
  > | null>(null);

  useEffect(() => {
    let cancelled = false;
    void loadExpoNotifications().then((mod) => {
      if (!cancelled) setNotificationsMod(mod);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const canOpenBusinessApp =
    auth.isAuthenticated &&
    persona.showMainApp &&
    persona.activePersona === 'business';

  const canSwitchToBusiness =
    auth.isAuthenticated &&
    persona.showMainApp &&
    persona.activePersona !== 'business' &&
    persona.personas.includes('business') &&
    !persona.pickingPersona;

  useEffect(() => {
    if (!notificationsMod || !navReady) return;

    const openFromResponse = (response: NotificationResponseLike): void => {
      const data = response.notification.request.content.data as
        | Record<string, unknown>
        | undefined;
      const boostId = boostIdFromNotificationPayload(data);
      if (!boostId) return;
      if (!markHandled(response.notification.request.identifier)) return;
      if (canOpenBusinessApp) {
        navigateWhenReady(boostId);
        return;
      }
      pendingBoostId = boostId;
      if (canSwitchToBusiness) void persona.selectPersona('business');
    };

    const sub = notificationsMod.addNotificationResponseReceivedListener(
      (response) => openFromResponse(response as NotificationResponseLike)
    );

    if (!handledInitialResponse.current) {
      handledInitialResponse.current = true;
      void notificationsMod.getLastNotificationResponseAsync().then((last) => {
        if (!last) return;
        const data = last.notification.request.content.data as
          | Record<string, unknown>
          | undefined;
        if (!boostIdFromNotificationPayload(data)) return;
        openFromResponse(last as NotificationResponseLike);
        if (
          typeof notificationsMod.clearLastNotificationResponseAsync ===
          'function'
        ) {
          void notificationsMod.clearLastNotificationResponseAsync();
        }
      });
    }

    return () => sub.remove();
  }, [
    notificationsMod,
    navReady,
    canOpenBusinessApp,
    canSwitchToBusiness,
    persona,
  ]);

  useEffect(() => {
    if (!navReady || !canOpenBusinessApp || !pendingBoostId) return;
    navigateWhenReady(pendingBoostId);
  }, [navReady, canOpenBusinessApp, persona.activePersona]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && canOpenBusinessApp && pendingBoostId) {
        navigateWhenReady(pendingBoostId);
      }
    });
    return () => sub.remove();
  }, [canOpenBusinessApp]);
}

/** Test helper: forget handled response ids. */
export function resetHandledBoostNotificationResponses(): void {
  handledResponseIds.clear();
  pendingBoostId = null;
}

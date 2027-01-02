import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { CommonActions } from '@react-navigation/native';
import { loadExpoNotifications } from '../services/expoNotificationsLoader';
import { rootNavigationRef } from '../navigation/rootNavigationRef';
import { useStore } from '../stores/RootStore';

import {
  parseItemConversationPush,
  type ItemConversationPush,
} from '../utils/itemConversationPush';

let pending: ItemConversationPush | null = null;

function openPending(activePersona: string | null | undefined, canOpen: boolean): boolean {
  if (!pending) return true;
  if (!canOpen || pending.persona !== activePersona || !rootNavigationRef.isReady()) {
    return false;
  }
  const routeNames = rootNavigationRef.getRootState()?.routeNames ?? [];
  if (!routeNames.includes('ItemConversation')) return false;
  const { conversationId } = pending;
  pending = null;
  rootNavigationRef.dispatch(
    CommonActions.navigate({ name: 'ItemConversation', params: { conversationId } })
  );
  return true;
}

/** Opens the item conversation when a user taps an availability push notification. */
export function useNotificationOpenedItemConversationNavigation(navReady: boolean): void {
  const { auth, persona } = useStore();
  const handledInitial = useRef(false);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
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

  const activePersona = persona.activePersona;
  const canOpen =
    navReady &&
    auth.isAuthenticated &&
    persona.showMainApp &&
    (activePersona === 'client' || activePersona === 'business');

  useEffect(() => {
    const clearRetry = () => {
      if (retryTimer.current) clearTimeout(retryTimer.current);
      retryTimer.current = null;
    };

    const flush = (attempts = 0) => {
      clearRetry();
      if (openPending(activePersona, canOpen)) return;
      if (
        pending &&
        auth.isAuthenticated &&
        persona.showMainApp &&
        pending.persona !== activePersona &&
        persona.personas.includes(pending.persona) &&
        !persona.pickingPersona
      ) {
        void persona.selectPersona(pending.persona);
      }
      if (attempts < 24 && pending) {
        // Avoid repeatedly requesting a persona switch while waiting for navigation.
        retryTimer.current = setTimeout(() => retryOpen(attempts + 1), 250);
      }
    };

    const retryOpen = (attempts: number) => {
      clearRetry();
      if (openPending(activePersona, canOpen)) return;
      if (attempts < 24 && pending) {
        retryTimer.current = setTimeout(() => retryOpen(attempts + 1), 250);
      }
    };

    let cleanupListener: (() => void) | undefined;
    if (notificationsMod && navReady) {
      const openFromData = (data: Record<string, unknown> | undefined) => {
        const parsed = parseItemConversationPush(data);
        if (!parsed) return;
        pending = parsed;
        flush();
      };
      const sub = notificationsMod.addNotificationResponseReceivedListener((response) => {
        openFromData(
          response.notification.request.content.data as Record<string, unknown> | undefined
        );
      });
      if (!handledInitial.current) {
        handledInitial.current = true;
        void notificationsMod.getLastNotificationResponseAsync().then((last) => {
          if (!last) return;
          const data = last.notification.request.content.data as
            | Record<string, unknown>
            | undefined;
          if (!parseItemConversationPush(data)) return;
          openFromData(data);
          if (typeof notificationsMod.clearLastNotificationResponseAsync === 'function') {
            void notificationsMod.clearLastNotificationResponseAsync();
          }
        });
      }
      cleanupListener = () => sub.remove();
    }

    if (pending) flush();
    const appSub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && pending) flush();
    });

    return () => {
      clearRetry();
      cleanupListener?.();
      appSub.remove();
    };
  }, [notificationsMod, navReady, canOpen, activePersona, auth, persona]);
}

import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { loadExpoNotifications } from '../services/expoNotificationsLoader';
import { navigateToMyRatingsFromPush } from '../navigation/rootNavigationRef';
import { useStore } from '../stores/RootStore';
import type { PersonaSlug } from '../types/persona';
import {
  canSwitchToPersona,
  isOnPersona,
  parsePersonaFromPushData,
} from '../utils/notificationPersona';

let pendingPersona: PersonaSlug | null = null;
let navigateInFlight = false;

function isRatingReceivedPush(data: Record<string, unknown> | undefined): boolean {
  return data?.type === 'rating_received';
}

function resolveTargetPersona(
  data: Record<string, unknown> | undefined,
  active: PersonaSlug,
  enrolled: PersonaSlug[]
): PersonaSlug {
  const fromPush = parsePersonaFromPushData(data);
  if (fromPush && enrolled.includes(fromPush)) return fromPush;
  if (enrolled.includes(active)) return active;
  return enrolled[0] ?? active;
}

function navigateWhenReady(maxAttempts = 24): void {
  if (navigateInFlight) return;
  navigateInFlight = true;
  let attempts = 0;
  const tryNavigate = () => {
    attempts += 1;
    if (navigateToMyRatingsFromPush()) {
      pendingPersona = null;
      navigateInFlight = false;
      return;
    }
    if (attempts < maxAttempts) {
      setTimeout(tryNavigate, 250);
      return;
    }
    navigateInFlight = false;
  };
  tryNavigate();
}

function flushPending(canOpen: boolean): void {
  if (!canOpen || !pendingPersona || navigateInFlight) return;
  navigateWhenReady();
}

/**
 * Opens My Ratings when the user taps a rating_received push.
 * Switches to the persona encoded on the push when needed.
 */
export function useNotificationOpenedRatingReceivedNavigation(
  navReady: boolean
): void {
  const { auth, persona } = useStore();
  const handledInitial = useRef(false);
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

  const enrolled = persona.personas as PersonaSlug[];
  const active = persona.activePersona as PersonaSlug;
  const canOpenMainApp = auth.isAuthenticated && persona.showMainApp;

  useEffect(() => {
    if (!notificationsMod || !navReady) return;

    const openFromData = (data: Record<string, unknown> | undefined): void => {
      if (!isRatingReceivedPush(data)) return;
      const target = resolveTargetPersona(data, active, enrolled);
      const onTarget = isOnPersona({
        isAuthenticated: auth.isAuthenticated,
        showMainApp: persona.showMainApp,
        activePersona: active,
        target,
      });
      if (onTarget) {
        navigateWhenReady();
        return;
      }
      pendingPersona = target;
      if (
        canSwitchToPersona({
          isAuthenticated: auth.isAuthenticated,
          showMainApp: persona.showMainApp,
          activePersona: active,
          enrolled,
          pickingPersona: persona.pickingPersona,
          target,
        })
      ) {
        void persona.selectPersona(target);
      }
    };

    const sub = notificationsMod.addNotificationResponseReceivedListener(
      (response) => {
        const data = response.notification.request.content.data as
          | Record<string, unknown>
          | undefined;
        openFromData(data);
      }
    );

    if (!handledInitial.current) {
      handledInitial.current = true;
      void notificationsMod.getLastNotificationResponseAsync().then((last) => {
        if (!last) return;
        const data = last.notification.request.content.data as
          | Record<string, unknown>
          | undefined;
        if (!isRatingReceivedPush(data)) return;
        openFromData(data);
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
    auth.isAuthenticated,
    active,
    enrolled,
    persona,
  ]);

  useEffect(() => {
    if (!auth.isAuthenticated) pendingPersona = null;
  }, [auth.isAuthenticated]);

  useEffect(() => {
    if (!navReady || !canOpenMainApp || !pendingPersona) return;
    if (active !== pendingPersona) return;
    flushPending(true);
  }, [navReady, canOpenMainApp, active, persona.activePersona]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && canOpenMainApp && pendingPersona === active) {
        flushPending(true);
      }
    });
    return () => sub.remove();
  }, [canOpenMainApp, active]);
}

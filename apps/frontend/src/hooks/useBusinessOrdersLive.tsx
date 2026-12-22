import { gql, useSubscription } from '@apollo/client';
import React, {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { useSessionAuth } from '../contexts/SessionAuthContext';
import { DELEGATION_PERMISSIONS } from '../types/delegation';
import { useUserProfileContext } from '../contexts/UserProfileContext';
import {
  BUSINESS_LIVE_TERMINAL_STATUSES,
  BUSINESS_ORDERS_LIVE_DEBOUNCE_MS,
  businessOrdersLiveFingerprint,
  createLiveRefreshScheduler,
  type BusinessOrderLiveRow,
} from '../utils/businessOrdersLive';
import { tokenAllowsHasuraRole } from '../utils/jwtHasura';
import { terminateHasuraWebsocket } from './useGraphQLSubscription';

const BusinessOrdersLiveContext = createContext(0);

const terminalStatusFilter = BUSINESS_LIVE_TERMINAL_STATUSES.map(
  (status) => `"${status}"`
).join(', ');

const BUSINESS_ORDERS_LIVE = gql`
  subscription BusinessOrdersLive {
    orders(
      where: { current_status: { _nin: [${terminalStatusFilter}] } }
    ) {
      id
      current_status
      payment_status
      updated_at
    }
  }
`;

/** Delegate subscription: role user, narrowed to the active grant's location. */
const DELEGATE_ORDERS_LIVE = gql`
  subscription DelegateOrdersLive($locationId: uuid!) {
    orders(
      where: {
        business_location_id: { _eq: $locationId }
        current_status: { _nin: [${terminalStatusFilter}] }
      }
    ) {
      id
      current_status
      payment_status
      updated_at
    }
  }
`;

interface LiveSubscriptionData {
  orders: BusinessOrderLiveRow[];
}

function useBusinessRoleAllowed(enabled: boolean): boolean {
  const { getAccessToken } = useSessionAuth();
  const [allowed, setAllowed] = useState(false);

  useEffect(() => {
    if (!enabled) {
      setAllowed(false);
      return undefined;
    }
    let cancelled = false;
    void getAccessToken()
      .then((token) => {
        if (cancelled) return;
        setAllowed(!!token && tokenAllowsHasuraRole(token, 'business'));
      })
      .catch(() => {
        if (!cancelled) setAllowed(false);
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, getAccessToken]);

  return allowed;
}

function DelegateOrdersLiveSubscriber({
  locationId,
  onRevision,
}: {
  locationId: string;
  onRevision: () => void;
}) {
  const onRevisionRef = useRef(onRevision);
  const schedulerRef = useRef(
    createLiveRefreshScheduler(BUSINESS_ORDERS_LIVE_DEBOUNCE_MS, () => {
      onRevisionRef.current();
    })
  );
  // Only keep the socket open while the tab is visible.
  const [visible, setVisible] = useState(
    () => typeof document === 'undefined' || document.visibilityState !== 'hidden'
  );

  useEffect(() => {
    onRevisionRef.current = onRevision;
  }, [onRevision]);

  useLayoutEffect(() => {
    // Reconnect so the socket picks up x-hasura-role: user for the delegation context.
    terminateHasuraWebsocket();
    return () => terminateHasuraWebsocket();
  }, []);

  useEffect(() => {
    const onVisibility = () => {
      const next = document.visibilityState !== 'hidden';
      setVisible(next);
      // Catch up on changes missed while the tab was hidden.
      if (next) onRevisionRef.current();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  useEffect(() => () => schedulerRef.current.cancel(), []);

  useSubscription<LiveSubscriptionData>(DELEGATE_ORDERS_LIVE, {
    variables: { locationId },
    skip: !visible,
    onData: ({ data }) => {
      const fingerprint = businessOrdersLiveFingerprint(data.data?.orders);
      schedulerRef.current.push(fingerprint);
    },
    onError: () => undefined,
  });

  return null;
}

function BusinessOrdersLiveSubscriber({
  onRevision,
}: {
  onRevision: () => void;
}) {
  const onRevisionRef = useRef(onRevision);
  const allowed = useBusinessRoleAllowed(true);
  const schedulerRef = useRef(
    createLiveRefreshScheduler(BUSINESS_ORDERS_LIVE_DEBOUNCE_MS, () => {
      onRevisionRef.current();
    })
  );

  useEffect(() => {
    onRevisionRef.current = onRevision;
  }, [onRevision]);

  useLayoutEffect(() => {
    if (allowed) terminateHasuraWebsocket();
  }, [allowed]);

  useEffect(() => () => schedulerRef.current.cancel(), []);

  useSubscription<LiveSubscriptionData>(BUSINESS_ORDERS_LIVE, {
    skip: !allowed,
    onData: ({ data }) => {
      const fingerprint = businessOrdersLiveFingerprint(data.data?.orders);
      schedulerRef.current.push(fingerprint);
    },
    onError: () => undefined,
  });

  return null;
}

export function BusinessOrdersLiveProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { isAuthenticated } = useSessionAuth();
  const { userType, isDelegationContext, activeDelegation } =
    useUserProfileContext();
  const [revision, setRevision] = useState(0);
  const enabled =
    isAuthenticated && userType === 'business' && !isDelegationContext;
  const delegateLocationId = activeDelegation?.locationId ?? null;
  const delegateEnabled =
    isAuthenticated &&
    isDelegationContext &&
    !!delegateLocationId &&
    !!activeDelegation?.permissions?.some(
      (permission) =>
        permission === DELEGATION_PERMISSIONS.ORDERS_READ ||
        permission === DELEGATION_PERMISSIONS.ORDERS_MANAGE
    );
  const bump = () => setRevision((current) => current + 1);

  return (
    <BusinessOrdersLiveContext.Provider value={revision}>
      {enabled ? <BusinessOrdersLiveSubscriber onRevision={bump} /> : null}
      {delegateEnabled && delegateLocationId ? (
        <DelegateOrdersLiveSubscriber
          key={delegateLocationId}
          locationId={delegateLocationId}
          onRevision={bump}
        />
      ) : null}
      {children}
    </BusinessOrdersLiveContext.Provider>
  );
}

export function useBusinessOrdersLiveRevision(): number {
  return useContext(BusinessOrdersLiveContext);
}

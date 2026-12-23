import { act, renderHook, waitFor } from '@testing-library/react-native';
import { AppState } from 'react-native';

const mockSubscribe = jest.fn();
const mockUnsubscribe = jest.fn();
const mockTerminate = jest.fn();
const mockBump = jest.fn();
let mockGrant: { locationId: string; permissions: string[] } | null = null;
let mockNext: ((value: { data?: { orders: unknown[] } }) => void) | null = null;

jest.mock('../../services/apolloClient', () => ({
  getClient: () => ({
    subscribe: (options: unknown) => {
      mockSubscribe(options);
      return {
        subscribe: (observer: { next: (v: { data?: { orders: unknown[] } }) => void }) => {
          mockNext = observer.next;
          return { unsubscribe: mockUnsubscribe };
        },
      };
    },
  }),
  terminateHasuraWebsocket: () => mockTerminate(),
}));
jest.mock('../../stores/RootStore', () => ({
  useStore: () => ({
    incomingOrder: { bumpLiveRevision: mockBump, setOrdersLiveStatus: jest.fn() },
    persona: { activeDelegation: mockGrant },
  }),
}));

import {
  delegateCanWatchOrders,
  useDelegateOrdersLive,
} from './useDelegateOrdersLive';

type AppStateHandler = (state: string) => void;
let appStateHandlers: AppStateHandler[] = [];
const removeAppState = jest.fn();

async function emit(orders: unknown[]) {
  await act(async () => {
    mockNext?.({ data: { orders } });
  });
}

async function advance(ms: number) {
  await act(async () => {
    jest.advanceTimersByTime(ms);
  });
}

const row = (id: string, status: string, updated = 't1') => ({
  id,
  current_status: status,
  payment_status: 'paid',
  updated_at: updated,
});

beforeEach(() => {
  jest.useFakeTimers();
  mockSubscribe.mockClear();
  mockUnsubscribe.mockClear();
  mockTerminate.mockClear();
  mockBump.mockClear();
  removeAppState.mockClear();
  mockNext = null;
  appStateHandlers = [];
  mockGrant = { locationId: 'loc-1', permissions: ['delegation.orders.read'] };
  Object.defineProperty(AppState, 'currentState', { value: 'active', configurable: true });
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_e: string, h: AppStateHandler) => {
    appStateHandlers.push(h);
    return { remove: removeAppState };
  }) as never);
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('delegateCanWatchOrders', () => {
  it('needs orders read or manage on the grant', () => {
    expect(delegateCanWatchOrders(['delegation.orders.read'])).toBe(true);
    expect(delegateCanWatchOrders(['delegation.orders.manage'])).toBe(true);
    expect(delegateCanWatchOrders(['delegation.items.manage'])).toBe(false);
    expect(delegateCanWatchOrders([])).toBe(false);
    expect(delegateCanWatchOrders(null)).toBe(false);
  });
});

describe('useDelegateOrdersLive', () => {
  it('opens one subscription scoped to the active grant location', async () => {
    const { unmount } = await renderHook(() => useDelegateOrdersLive());
    await waitFor(() => expect(mockSubscribe).toHaveBeenCalledTimes(1));
    const options = mockSubscribe.mock.calls[0][0] as {
      variables: { locationId: string };
      query: { loc: { source: { body: string } } };
    };
    expect(options.variables).toEqual({ locationId: 'loc-1' });
    expect(options.query.loc.source.body).toContain('business_location_id: { _eq: $locationId }');
    expect(mockTerminate).toHaveBeenCalledTimes(1);
    await unmount();
    expect(mockUnsubscribe).toHaveBeenCalledTimes(1);
    expect(removeAppState).toHaveBeenCalled();
    // Leaving the delegate shell drops the socket that carried the user role.
    expect(mockTerminate).toHaveBeenCalledTimes(2);
  });

  it('does not subscribe without an orders grant', async () => {
    mockGrant = { locationId: 'loc-1', permissions: ['delegation.items.read'] };
    await renderHook(() => useDelegateOrdersLive());
    mockGrant = null;
    await renderHook(() => useDelegateOrdersLive());
    await act(async () => undefined);
    expect(mockSubscribe).not.toHaveBeenCalled();
    expect(mockTerminate).not.toHaveBeenCalled();
  });

  it('catches up on the first snapshot, then bumps once per coalesced change', async () => {
    await renderHook(() => useDelegateOrdersLive());
    await waitFor(() => expect(mockNext).not.toBeNull());
    await emit([row('o1', 'pending')]);
    await advance(1000);
    expect(mockBump).toHaveBeenCalledTimes(1);
    mockBump.mockClear();

    await emit([row('o1', 'confirmed')]);
    await emit([row('o1', 'confirmed'), row('o2', 'pending')]);
    await emit([row('o1', 'preparing'), row('o2', 'pending')]);
    await advance(1000);
    expect(mockBump).toHaveBeenCalledTimes(1);

    // Same snapshot again: nothing changed.
    await emit([row('o1', 'preparing'), row('o2', 'pending')]);
    await advance(1000);
    expect(mockBump).toHaveBeenCalledTimes(1);

    // Customer arrived or any row update changes updated_at.
    await emit([row('o1', 'preparing', 't2'), row('o2', 'pending')]);
    await advance(1000);
    expect(mockBump).toHaveBeenCalledTimes(2);
  });

  it('closes the subscription in the background and catches up on return', async () => {
    await renderHook(() => useDelegateOrdersLive());
    await waitFor(() => expect(mockSubscribe).toHaveBeenCalledTimes(1));
    await act(async () => appStateHandlers.forEach((h) => h('background')));
    expect(mockUnsubscribe).toHaveBeenCalledTimes(1);
    await act(async () => appStateHandlers.forEach((h) => h('active')));
    expect(mockSubscribe).toHaveBeenCalledTimes(2);
    expect(mockBump).toHaveBeenCalledTimes(1);
  });
});

import { act, renderHook, waitFor } from '@testing-library/react-native';
import { AppState } from 'react-native';

const mockSubscribe = jest.fn();
const mockUnsubscribe = jest.fn();
const mockTerminate = jest.fn();
const mockBump = jest.fn();
const mockStatus = jest.fn();
let mockNext: ((value: { data?: { orders: unknown[] } }) => void) | null = null;
let mockError: (() => void) | null = null;

jest.mock('../../services/apolloClient', () => ({
  getClient: () => ({
    subscribe: (options: unknown) => {
      mockSubscribe(options);
      return {
        subscribe: (observer: {
          next: (v: { data?: { orders: unknown[] } }) => void;
          error: () => void;
        }) => {
          mockNext = observer.next;
          mockError = observer.error;
          return { unsubscribe: mockUnsubscribe };
        },
      };
    },
  }),
  terminateHasuraWebsocket: () => mockTerminate(),
}));
jest.mock('../../services/auth0DirectService', () => ({
  __esModule: true,
  default: { getAccessToken: async () => 'token' },
}));
jest.mock('../../utils/jwtHasura', () => ({
  tokenAllowsHasuraRole: () => true,
}));
jest.mock('../../stores/RootStore', () => ({
  useStore: () => ({
    incomingOrder: { bumpLiveRevision: mockBump, setOrdersLiveStatus: mockStatus },
  }),
}));

import { useBusinessOrdersLive } from './useBusinessOrdersLive';

type AppStateHandler = (state: string) => void;
let appStateHandlers: AppStateHandler[] = [];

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
  mockStatus.mockClear();
  mockNext = null;
  mockError = null;
  appStateHandlers = [];
  Object.defineProperty(AppState, 'currentState', { value: 'active', configurable: true });
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_e: string, h: AppStateHandler) => {
    appStateHandlers.push(h);
    return { remove: jest.fn() };
  }) as never);
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('useBusinessOrdersLive', () => {
  it('catches up on the first snapshot without waiting for a push', async () => {
    await renderHook(() => useBusinessOrdersLive());
    await waitFor(() => expect(mockNext).not.toBeNull());
    await act(async () => {
      mockNext?.({ data: { orders: [row('o1', 'pending')] } });
    });
    expect(mockBump).toHaveBeenCalledTimes(1);
    expect(mockStatus).toHaveBeenCalledWith('live');
  });

  it('marks the socket disconnected on error and catches up on foreground', async () => {
    await renderHook(() => useBusinessOrdersLive());
    await waitFor(() => expect(mockSubscribe).toHaveBeenCalledTimes(1));
    await act(async () => mockError?.());
    expect(mockStatus).toHaveBeenCalledWith('disconnected');
    await act(async () => appStateHandlers.forEach((h) => h('background')));
    await act(async () => appStateHandlers.forEach((h) => h('active')));
    expect(mockSubscribe.mock.calls.length).toBeGreaterThan(1);
    expect(mockBump).toHaveBeenCalled();
  });

  it('reconnects after a dropped socket without waiting for a push', async () => {
    await renderHook(() => useBusinessOrdersLive());
    await waitFor(() => expect(mockSubscribe).toHaveBeenCalledTimes(1));
    await act(async () => mockError?.());
    expect(mockStatus).toHaveBeenCalledWith('disconnected');
    await act(async () => {
      jest.advanceTimersByTime(1500);
    });
    expect(mockSubscribe.mock.calls.length).toBeGreaterThan(1);
    expect(mockBump).toHaveBeenCalled();
  });
});

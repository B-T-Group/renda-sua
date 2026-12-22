import { act, renderHook, waitFor } from '@testing-library/react-native';
import { AppState } from 'react-native';

const mockSubscribe = jest.fn();
const mockUnsubscribe = jest.fn();
let mockNext: ((value: { data?: unknown }) => void) | null = null;
let mockFocused = true;

jest.mock('../services/apolloClient', () => ({
  getClient: () => ({
    subscribe: (options: unknown) => {
      mockSubscribe(options);
      return {
        subscribe: (observer: { next: (v: { data?: unknown }) => void }) => {
          mockNext = observer.next;
          return { unsubscribe: mockUnsubscribe };
        },
      };
    },
  }),
}));
jest.mock('@react-navigation/native', () => ({
  useIsFocused: () => mockFocused,
}));

import { useMyOrdersLive } from './useMyOrdersLive';

type AppStateHandler = (state: string) => void;
let appStateHandlers: AppStateHandler[] = [];

async function emit(data: unknown) {
  await act(async () => {
    mockNext?.({ data });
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

function operationName(call: number): string {
  const options = mockSubscribe.mock.calls[call][0] as {
    query: { definitions: Array<{ name?: { value: string } }> };
  };
  return options.query.definitions[0]?.name?.value ?? '';
}

beforeEach(() => {
  jest.useFakeTimers();
  mockSubscribe.mockClear();
  mockUnsubscribe.mockClear();
  mockNext = null;
  mockFocused = true;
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

describe('useMyOrdersLive', () => {
  it('list: one subscription, baseline ignored, burst coalesced into one refresh', async () => {
    const onChange = jest.fn();
    const { unmount } = await renderHook(() => useMyOrdersLive({ onChange }));
    await waitFor(() => expect(mockSubscribe).toHaveBeenCalledTimes(1));
    expect(operationName(0)).toBe('MyOrdersLive');

    await emit({ orders: [row('o1', 'pending')] });
    await advance(1000);
    expect(onChange).not.toHaveBeenCalled();

    await emit({ orders: [row('o1', 'confirmed')] });
    await emit({ orders: [row('o1', 'confirmed'), row('o2', 'pending')] });
    await advance(1000);
    expect(onChange).toHaveBeenCalledTimes(1);

    await unmount();
    expect(mockUnsubscribe).toHaveBeenCalledTimes(1);
  });

  it('detail: subscribes to one order by id and refreshes when it changes', async () => {
    const onChange = jest.fn();
    await renderHook(() => useMyOrdersLive({ orderId: 'o1', onChange }));
    await waitFor(() => expect(mockSubscribe).toHaveBeenCalledTimes(1));
    expect(operationName(0)).toBe('MyOrderLive');
    expect((mockSubscribe.mock.calls[0][0] as { variables: unknown }).variables).toEqual({
      orderId: 'o1',
    });
    await emit({ orders_by_pk: row('o1', 'ready_for_pickup') });
    await emit({ orders_by_pk: row('o1', 'ready_for_pickup', 't2') });
    await advance(1000);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('does not subscribe while the screen is blurred, disabled, or without an order id', async () => {
    mockFocused = false;
    await renderHook(() => useMyOrdersLive({ onChange: jest.fn() }));
    mockFocused = true;
    await renderHook(() => useMyOrdersLive({ enabled: false, onChange: jest.fn() }));
    await renderHook(() => useMyOrdersLive({ orderId: null, onChange: jest.fn() }));
    await act(async () => undefined);
    expect(mockSubscribe).not.toHaveBeenCalled();
  });

  it('unsubscribes in the background and catches up once on return', async () => {
    const onChange = jest.fn();
    await renderHook(() => useMyOrdersLive({ onChange }));
    await waitFor(() => expect(mockSubscribe).toHaveBeenCalledTimes(1));
    await act(async () => appStateHandlers.forEach((h) => h('background')));
    expect(mockUnsubscribe).toHaveBeenCalledTimes(1);
    await act(async () => appStateHandlers.forEach((h) => h('active')));
    await waitFor(() => expect(mockSubscribe).toHaveBeenCalledTimes(2));
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});

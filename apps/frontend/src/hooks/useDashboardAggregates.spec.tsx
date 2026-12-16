import { act, renderHook, waitFor } from '@testing-library/react';
import { useDashboardAggregates } from './useDashboardAggregates';
import { useBusinessVerification } from './useBusinessVerification';
import { useBusinessDashboardActions } from './useBusinessDashboardActions';
import { clearDashboardDataCache } from '../utils/dashboardDataCache';

const mockGet = jest.fn();
let mockApiClient: { get: jest.Mock } | null;

jest.mock('./useApiClient', () => ({
  useApiClient: () => mockApiClient,
}));
jest.mock('./useBusinessOrdersLive', () => ({
  useBusinessOrdersLiveRevision: () => 0,
}));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (_k: string, fallback?: string) => fallback ?? _k }),
}));

const aggregates = { ordersTotal: 3, ordersByStatus: {}, itemCount: 1 };

function respond(path: string) {
  if (path === '/dashboard/aggregates') return { data: { success: true, data: aggregates } };
  if (path === '/business-verification/status') {
    return { data: { success: true, data: { can_accept_orders: true } } };
  }
  if (path === '/dashboard/actions') return { data: { success: true, data: { actions: [] } } };
  throw new Error(`unexpected ${path}`);
}

const calls = (path: string) => mockGet.mock.calls.filter(([p]) => p === path).length;

describe('business dashboard shared data (load once, share across screens)', () => {
  beforeEach(() => {
    clearDashboardDataCache();
    mockGet.mockReset();
    mockGet.mockImplementation(async (path: string) => respond(path));
    mockApiClient = { get: mockGet };
  });

  it('two screens mounted together share one aggregates request', async () => {
    const a = renderHook(() => useDashboardAggregates('biz-1'));
    const b = renderHook(() => useDashboardAggregates('biz-1'));
    await waitFor(() => expect(a.result.current.aggregates).toEqual(aggregates));
    await waitFor(() => expect(b.result.current.aggregates).toEqual(aggregates));
    expect(calls('/dashboard/aggregates')).toBe(1);
  });

  it('a second screen paints from the fresh cache without a new request', async () => {
    const home = renderHook(() => useDashboardAggregates('biz-1'));
    await waitFor(() => expect(home.result.current.aggregates).toEqual(aggregates));
    home.unmount();

    const todo = renderHook(() => useDashboardAggregates('biz-1'));
    expect(todo.result.current.aggregates).toEqual(aggregates);
    expect(todo.result.current.loading).toBe(false);
    expect(calls('/dashboard/aggregates')).toBe(1);
  });

  it('refresh() still goes to the network', async () => {
    const { result } = renderHook(() => useDashboardAggregates('biz-1'));
    await waitFor(() => expect(result.current.aggregates).toEqual(aggregates));
    await act(async () => {
      await result.current.refresh();
    });
    expect(calls('/dashboard/aggregates')).toBe(2);
  });

  it('does not reuse another business’s aggregates', async () => {
    const first = renderHook(() => useDashboardAggregates('biz-1'));
    await waitFor(() => expect(first.result.current.aggregates).toEqual(aggregates));
    const other = renderHook(() => useDashboardAggregates('biz-2'));
    expect(other.result.current.aggregates).toBeNull();
    await waitFor(() => expect(calls('/dashboard/aggregates')).toBe(2));
  });

  it('verification and actions are shared the same way', async () => {
    const v1 = renderHook(() => useBusinessVerification(true));
    const a1 = renderHook(() => useBusinessDashboardActions());
    await waitFor(() => expect(v1.result.current.status).not.toBeNull());
    await waitFor(() => expect(calls('/dashboard/actions')).toBe(1));
    const v2 = renderHook(() => useBusinessVerification(true));
    const a2 = renderHook(() => useBusinessDashboardActions());
    expect(v2.result.current.status).toEqual({ can_accept_orders: true });
    expect(a2.result.current.items).toEqual([]);
    expect(calls('/business-verification/status')).toBe(1);
    expect(calls('/dashboard/actions')).toBe(1);
    a1.unmount();
  });

  it('logout clears the cache', async () => {
    const home = renderHook(() => useDashboardAggregates('biz-1'));
    await waitFor(() => expect(home.result.current.aggregates).toEqual(aggregates));
    clearDashboardDataCache();
    const next = renderHook(() => useDashboardAggregates('biz-1'));
    expect(next.result.current.aggregates).toBeNull();
    await waitFor(() => expect(calls('/dashboard/aggregates')).toBe(2));
  });
});

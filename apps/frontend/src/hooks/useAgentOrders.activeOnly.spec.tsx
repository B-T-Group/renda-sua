import { renderHook, waitFor } from '@testing-library/react';
import { AGENT_FINISHED_ORDER_STATUSES, useAgentOrders } from './useAgentOrders';

const mockGet = jest.fn();
// Stable client, like the real hook (a new object per render would refetch).
const mockClient = { get: (...args: unknown[]) => mockGet(...args), post: jest.fn() };

jest.mock('./useApiClient', () => ({
  useApiClient: () => mockClient,
}));
jest.mock('./useBackendOrders', () => ({
  useBackendOrders: () => ({}),
}));
jest.mock('./useCurrentLocation', () => ({
  useCurrentLocation: () => ({ location: null, getCurrentLocation: jest.fn() }),
}));
jest.mock('./useDistanceMatrix', () => ({
  useDistanceMatrix: () => ({ fetchDistanceMatrix: jest.fn() }),
}));

describe('useAgentOrders activeOnly', () => {
  beforeEach(() => {
    mockGet.mockReset();
    mockGet.mockResolvedValue({ data: { success: true, orders: [] } });
  });

  it('asks only for orders still in play', async () => {
    const { unmount } = renderHook(() => useAgentOrders({ activeOnly: true }));
    await waitFor(() => expect(mockGet).toHaveBeenCalled());
    unmount();
    const [path, config] = mockGet.mock.calls[0];
    expect(path).toBe('/orders');
    expect(JSON.parse(config.params.filters)).toEqual({
      current_status: { _nin: [...AGENT_FINISHED_ORDER_STATUSES] },
    });
  });

  it('keeps the full list by default (Orders hub)', async () => {
    const { unmount } = renderHook(() => useAgentOrders());
    await waitFor(() => expect(mockGet).toHaveBeenCalled());
    expect(mockGet.mock.calls.every((call) => call.length === 1 && call[0] === '/orders')).toBe(true);
    unmount();
  });
});

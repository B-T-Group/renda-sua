import { renderHook, waitFor } from '@testing-library/react';
import { CLIENT_SHOP_HOME_ORDERS_FILTER } from '../utils/orderListGrouping';
import { useOrders } from './useOrders';

const mockGet = jest.fn();
const mockClient = { get: (...args: unknown[]) => mockGet(...args) };

jest.mock('./useApiClient', () => ({
  useApiClient: () => mockClient,
}));

describe('useOrders shop home filters', () => {
  beforeEach(() => {
    mockGet.mockReset();
    mockGet.mockResolvedValue({ data: { success: true, orders: [] } });
  });

  it('asks GET /orders for live and delivered rows with no newest-N cap', async () => {
    const { unmount } = renderHook(() =>
      useOrders({ filters: CLIENT_SHOP_HOME_ORDERS_FILTER })
    );
    await waitFor(() => expect(mockGet).toHaveBeenCalled());
    unmount();
    const url = String(mockGet.mock.calls[0][0]);
    expect(url.startsWith('/orders?')).toBe(true);
    expect(url).not.toContain('limit=');
    const params = new URLSearchParams(url.slice(url.indexOf('?') + 1));
    expect(JSON.parse(params.get('filters') || '{}')).toEqual(
      CLIENT_SHOP_HOME_ORDERS_FILTER
    );
  });
});

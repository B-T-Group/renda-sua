import { renderHook, waitFor } from '@testing-library/react';
import { clearMarketPickerCountsCache, useMarketPickerCounts } from './useMarketPickerCounts';

const mockGet = jest.fn();
const mockApi = { get: mockGet };
jest.mock('./useApiClient', () => ({ useApiClient: () => mockApi }));

const statesBody = {
  states: [{ state: 'Littoral', inventoryCount: 640, rentalCount: 18 }],
  totalItemCount: 1240,
  totalRentalCount: 32,
};

function route(opts: { exports?: number | 'fail'; states?: 'fail' }) {
  mockGet.mockImplementation((url: string) => {
    if (url === '/locations/market-states') {
      return opts.states === 'fail'
        ? Promise.reject(new Error('boom'))
        : Promise.resolve({ data: statesBody });
    }
    if (opts.exports === 'fail') return Promise.reject(new Error('boom'));
    return Promise.resolve({ data: { data: { items: [], total: opts.exports ?? 0 } } });
  });
}

beforeEach(() => {
  mockGet.mockReset();
  clearMarketPickerCountsCache();
});

describe('useMarketPickerCounts', () => {
  it('uses market-states catalog=all plus one export_only count (limit=1), no summing', async () => {
    route({ exports: 86 });
    const { result } = renderHook(() => useMarketPickerCounts('CM', true));
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.counts).toEqual({ rentals: 32, exports: 86, shop: 1240 });
    expect(result.current.states).toEqual([
      { state: 'Littoral', inventoryCount: 640, rentalCount: 18, itemCount: 640 },
    ]);
    expect(mockGet).toHaveBeenCalledWith('/locations/market-states', {
      params: { countryCode: 'CM', catalog: 'all' },
    });
    expect(mockGet).toHaveBeenCalledWith('/inventory-items?export_only=true&limit=1&country_code=CM');
  });

  it('returns no counts (strip hidden) when the exports call fails but keeps state rows', async () => {
    route({ exports: 'fail' });
    const { result } = renderHook(() => useMarketPickerCounts('CM', true));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.counts).toBeNull();
    expect(result.current.states).toHaveLength(1);
    expect(result.current.statesFailed).toBe(false);
  });

  it('flags a failed states call and returns no counts', async () => {
    route({ exports: 3, states: 'fail' });
    const { result } = renderHook(() => useMarketPickerCounts('CM', true));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.counts).toBeNull();
    expect(result.current.states).toEqual([]);
    expect(result.current.statesFailed).toBe(true);
  });

  it('keeps a real zero exports count (not a failure)', async () => {
    route({ exports: 0 });
    const { result } = renderHook(() => useMarketPickerCounts('CA', true));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.counts?.exports).toBe(0);
  });

  it('does nothing while the dialog is closed', () => {
    route({ exports: 1 });
    const { result } = renderHook(() => useMarketPickerCounts('CM', false));
    expect(result.current.loading).toBe(false);
    expect(mockGet).not.toHaveBeenCalled();
  });

  it('does not copy a shop count into rentals when rentalCount is omitted', async () => {
    mockGet.mockImplementation((url: string) => {
      if (url === '/locations/market-states') {
        return Promise.resolve({
          data: {
            states: [{ state: 'Littoral', inventoryCount: 640 }],
            totalItemCount: 1240,
          },
        });
      }
      return Promise.resolve({ data: { data: { total: 1 } } });
    });
    const { result } = renderHook(() => useMarketPickerCounts('CM', true));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.states[0]).toEqual({
      state: 'Littoral',
      inventoryCount: 640,
      rentalCount: 0,
      itemCount: 640,
    });
    expect(result.current.counts).toEqual({ rentals: 0, exports: 1, shop: 1240 });
  });

  it('hides a non-numeric exports total and retries it on the next open', async () => {
    mockGet.mockImplementation((url: string) => {
      if (url === '/locations/market-states') {
        return Promise.resolve({ data: statesBody });
      }
      return Promise.resolve({ data: { data: { total: '86' } } });
    });
    const first = renderHook(() => useMarketPickerCounts('CM', true));
    await waitFor(() => expect(first.result.current.loading).toBe(false));
    expect(first.result.current.counts).toBeNull();
    expect(first.result.current.totals).toEqual({ rentals: 32, shop: 1240 });
    first.unmount();
    mockGet.mockClear();

    const second = renderHook(() => useMarketPickerCounts('CM', true));
    await waitFor(() => expect(second.result.current.loading).toBe(false));
    expect(mockGet).toHaveBeenCalled();
  });

  it('reuses a complete answer and refetches after a failed exports count', async () => {
    route({ exports: 86 });
    const first = renderHook(() => useMarketPickerCounts('CM', true));
    await waitFor(() => expect(first.result.current.counts?.exports).toBe(86));
    first.unmount();
    mockGet.mockClear();

    const cached = renderHook(() => useMarketPickerCounts('CM', true));
    await waitFor(() => expect(cached.result.current.counts?.exports).toBe(86));
    expect(mockGet).not.toHaveBeenCalled();
    cached.unmount();
    clearMarketPickerCountsCache();

    route({ exports: 'fail' });
    const failed = renderHook(() => useMarketPickerCounts('CM', true));
    await waitFor(() => expect(failed.result.current.loading).toBe(false));
    expect(failed.result.current.counts).toBeNull();
    failed.unmount();
    mockGet.mockClear();

    route({ exports: 4 });
    const retry = renderHook(() => useMarketPickerCounts('CM', true));
    await waitFor(() => expect(retry.result.current.counts?.exports).toBe(4));
    expect(mockGet).toHaveBeenCalled();
  });

  it('drops the previous country while the next one is loading', async () => {
    route({ exports: 86 });
    const { result, rerender } = renderHook(
      ({ code }: { code: string }) => useMarketPickerCounts(code, true),
      { initialProps: { code: 'CM' } }
    );
    await waitFor(() => expect(result.current.counts?.shop).toBe(1240));
    mockGet.mockImplementation(() => new Promise(() => undefined));
    rerender({ code: 'GA' });
    expect(result.current.loading).toBe(true);
    expect(result.current.counts).toBeNull();
    expect(result.current.states).toEqual([]);
  });
});

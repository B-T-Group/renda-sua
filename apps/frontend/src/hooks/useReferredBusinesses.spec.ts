import { act, renderHook, waitFor } from '@testing-library/react';
import { useReferredBusinesses } from './useReferredBusinesses';

const mockGet = jest.fn();
const mockApiClient = { get: (...args: unknown[]) => mockGet(...args) };

jest.mock('./useApiClient', () => ({
  useApiClient: () => mockApiClient,
}));

describe('useReferredBusinesses', () => {
  beforeEach(() => {
    mockGet.mockReset();
  });

  it('starts loading on the first fetch so the empty state is not shown early', () => {
    mockGet.mockReturnValue(new Promise(() => undefined));
    const { result } = renderHook(() => useReferredBusinesses('agent', true));
    expect(result.current.loading).toBe(true);
    expect(result.current.businesses).toEqual([]);
  });

  it('keeps previously loaded businesses while a refetch is in flight', async () => {
    mockGet.mockResolvedValue({
      data: { success: true, businesses: [{ id: 'b1' }] },
    });
    const { result } = renderHook(() => useReferredBusinesses('agent', true));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.businesses).toHaveLength(1);

    mockGet.mockReturnValue(new Promise(() => undefined));
    await act(async () => {
      void result.current.refresh();
    });
    expect(result.current.loading).toBe(true);
    expect(result.current.businesses).toHaveLength(1);
  });
});

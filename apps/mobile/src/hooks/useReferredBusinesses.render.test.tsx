import { act, renderHook, waitFor } from '@testing-library/react-native';

const mockGetSummary = jest.fn();
const mockListReferredBusinesses = jest.fn();

jest.mock('@/services/referralsApi', () => ({
  referralsApi: {
    getSummary: () => mockGetSummary(),
    listReferredBusinesses: () => mockListReferredBusinesses(),
  },
}));

import { useReferredBusinesses } from './useReferredBusinesses';

describe('useReferredBusinesses', () => {
  beforeEach(() => {
    mockGetSummary.mockReset();
    mockListReferredBusinesses.mockReset();
  });

  it('starts loading on the first fetch so callers do not treat an empty list as ready', async () => {
    mockGetSummary.mockReturnValue(new Promise(() => undefined));
    const { result } = await renderHook(() => useReferredBusinesses(true, true));
    expect(result.current.loading).toBe(true);
    expect(result.current.businesses).toEqual([]);
  });

  it('keeps previously loaded businesses while a refetch is in flight', async () => {
    mockGetSummary.mockResolvedValue({ success: true, referralCode: 'K7M2QA' });
    mockListReferredBusinesses.mockResolvedValue({
      success: true,
      businesses: [{ id: 'b1', name: 'Chez Mama Ngozi' }],
    });
    const { result } = await renderHook(() => useReferredBusinesses(true, true));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.businesses).toHaveLength(1);

    mockGetSummary.mockReturnValue(new Promise(() => undefined));
    mockListReferredBusinesses.mockReturnValue(new Promise(() => undefined));
    await act(async () => {
      void result.current.refetch();
    });
    expect(result.current.loading).toBe(true);
    expect(result.current.businesses).toHaveLength(1);
  });
});

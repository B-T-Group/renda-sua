import { act, renderHook, waitFor } from '@testing-library/react-native';
import { BROWSE_PAGE_SIZE, useInventoryCatalog } from './useInventoryCatalog';

jest.mock('../services/inventoryItemsApi', () => ({
  fetchPublicInventoryItems: jest.fn(),
  fetchAuthenticatedInventoryItems: jest.fn(),
}));

import {
  fetchPublicInventoryItems,
} from '../services/inventoryItemsApi';

const fetchPublic = jest.mocked(fetchPublicInventoryItems);

function pageEnvelope(
  items: { id: string }[],
  total = items.length,
  matchedStores?: { id: string }[]
) {
  return {
    success: true as const,
    message: 'ok',
    data: {
      items,
      total,
      page: 1,
      limit: 25,
      totalPages: Math.max(1, Math.ceil(total / 25)),
      ...(matchedStores ? { matched_stores: matchedStores } : {}),
    },
  };
}

const dish = {
  id: 'dish-1',
  item: {
    item_sub_category: {
      item_category: { name: ' Restaurant & Cooked Food ' },
    },
  },
};
const kettle = {
  id: 'kettle-1',
  item: { item_sub_category: { item_category: { name: 'Électroménager' } } },
};

describe('useInventoryCatalog export_only clearing', () => {
  beforeEach(() => {
    fetchPublic.mockReset();
  });

  it('clears items and shows loading as soon as export_only turns on', async () => {
    let resolveExport: ((value: unknown) => void) | undefined;
    fetchPublic
      .mockResolvedValueOnce(
        pageEnvelope([{ id: 'local-1' }, { id: 'local-2' }], 2) as never
      )
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveExport = resolve;
          })
      );

    const { result, rerender } = await renderHook(
      ({ export_only }: { export_only?: boolean }) =>
        useInventoryCatalog({
          search: '',
          sort: 'relevance',
          countryCode: 'CM',
          export_only,
          enabled: true,
        }),
      { initialProps: { export_only: undefined } }
    );

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.items.map((i) => i.id)).toEqual([
      'local-1',
      'local-2',
    ]);

    await act(async () => {
      rerender({ export_only: true });
    });

    expect(result.current.items).toEqual([]);
    expect(result.current.loading).toBe(true);

    await act(async () => {
      resolveExport?.(pageEnvelope([{ id: 'export-1' }], 1));
    });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.items.map((i) => i.id)).toEqual(['export-1']);
  });

  it('clears export items as soon as export_only turns off', async () => {
    let resolveLocal: ((value: unknown) => void) | undefined;
    fetchPublic
      .mockResolvedValueOnce(
        pageEnvelope([{ id: 'export-1' }], 40, [{ id: 'store-1' }]) as never
      )
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveLocal = resolve;
          })
      );

    const { result, rerender } = await renderHook(
      ({ export_only }: { export_only?: boolean }) =>
        useInventoryCatalog({
          search: '',
          sort: 'relevance',
          countryCode: 'CM',
          export_only,
          enabled: true,
        }),
      { initialProps: { export_only: true as boolean | undefined } }
    );

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.total).toBe(40);
    expect(result.current.matchedStores).toEqual([{ id: 'store-1' }]);

    await act(async () => {
      rerender({ export_only: undefined });
    });

    expect(result.current.items).toEqual([]);
    expect(result.current.matchedStores).toEqual([]);
    expect(result.current.loading).toBe(true);
    expect(result.current.total).toBe(0);
    expect(result.current.totalPages).toBe(0);
    expect(result.current.page).toBe(1);

    await act(async () => {
      resolveLocal?.(pageEnvelope([{ id: 'local-1' }], 1));
    });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.items.map((item) => item.id)).toEqual(['local-1']);
  });

  it('does not load another page after the export request fails', async () => {
    fetchPublic
      .mockResolvedValueOnce(pageEnvelope([{ id: 'local-1' }], 50) as never)
      .mockRejectedValueOnce(new Error('export down'));

    const { result, rerender } = await renderHook(
      ({ export_only }: { export_only?: boolean }) =>
        useInventoryCatalog({
          search: '',
          sort: 'relevance',
          countryCode: 'CM',
          export_only,
          enabled: true,
        }),
      { initialProps: { export_only: undefined as boolean | undefined } }
    );

    await waitFor(() => expect(result.current.totalPages).toBe(2));
    await act(async () => {
      rerender({ export_only: true });
    });
    await waitFor(() => expect(result.current.error).toBe('export down'));

    expect(result.current.items).toEqual([]);
    expect(result.current.loading).toBe(false);
    expect(result.current.total).toBe(0);
    expect(result.current.totalPages).toBe(0);
    expect(result.current.page).toBe(1);
    expect(fetchPublic).toHaveBeenLastCalledWith(
      expect.objectContaining({ export_only: true, page: 1, limit: 25 }),
      expect.anything()
    );
    const calls = fetchPublic.mock.calls.length;
    await act(async () => {
      result.current.loadMore();
    });
    expect(fetchPublic).toHaveBeenCalledTimes(calls);
  });

  it('stops paging when a food request still includes other goods', async () => {
    fetchPublic.mockResolvedValue(
      pageEnvelope([dish, kettle], 400) as never
    );

    const { result } = await renderHook(() =>
      useInventoryCatalog({
        search: '',
        sort: 'relevance',
        countryCode: 'CM',
        food_only: true,
      })
    );

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.items.map((item) => item.id)).toEqual(['dish-1']);
    expect(result.current.total).toBe(1);
    expect(result.current.totalPages).toBe(1);
    expect(fetchPublic).toHaveBeenCalledWith(
      expect.objectContaining({ food_only: true, page: 1, limit: 25 }),
      expect.anything()
    );
    await act(async () => {
      result.current.loadMore();
    });
    expect(fetchPublic).toHaveBeenCalledTimes(1);
  });

  it('keeps paging a food catalog when every row is cooked food', async () => {
    fetchPublic.mockResolvedValue(pageEnvelope([dish], 50) as never);

    const { result } = await renderHook(() =>
      useInventoryCatalog({
        search: '',
        sort: 'relevance',
        food_only: true,
      })
    );

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.total).toBe(50);
    expect(result.current.totalPages).toBe(2);
    await act(async () => {
      result.current.loadMore();
    });
    await waitFor(() => expect(fetchPublic).toHaveBeenCalledTimes(2));
    expect(fetchPublic).toHaveBeenLastCalledWith(
      expect.objectContaining({ food_only: true, page: 2, limit: 25 }),
      expect.anything()
    );
  });
});

describe('useInventoryCatalog browse feed', () => {
  it('requests 50 clustered items per page and appends them in server order', async () => {
    fetchPublic.mockReset();
    fetchPublic
      .mockResolvedValueOnce(pageEnvelope([{ id: 'b' }, { id: 'a' }], 100) as never)
      .mockResolvedValueOnce(pageEnvelope([{ id: 'c' }], 100) as never);
    const { result } = await renderHook(() =>
      useInventoryCatalog({ search: '', sort: 'recommended', pageSize: BROWSE_PAGE_SIZE, clusterSimilar: true })
    );
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(fetchPublic).toHaveBeenCalledWith(
      expect.objectContaining({ page: 1, limit: 50, cluster_similar: true }),
      expect.anything()
    );
    await act(async () => {
      result.current.loadMore();
    });
    await waitFor(() => expect(result.current.items.map((i) => i.id)).toEqual(['b', 'a', 'c']));
    expect(fetchPublic).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 2, limit: 50, cluster_similar: true }),
      expect.anything()
    );
    expect(fetchPublic).toHaveBeenCalledTimes(2);
  });
});

describe('useInventoryCatalog lane switching (Shop <-> Food)', () => {
  beforeEach(() => {
    fetchPublic.mockReset();
  });

  type LaneProps = { food_only?: boolean; export_only?: boolean };

  async function renderLanes(initialProps: LaneProps) {
    return renderHook(
      ({ food_only, export_only }: LaneProps) =>
        useInventoryCatalog({
          search: '',
          sort: 'relevance',
          countryCode: 'CM',
          food_only,
          export_only,
          enabled: true,
        }),
      { initialProps }
    );
  }

  function pending() {
    let resolve: ((value: unknown) => void) | undefined;
    const promise = new Promise<never>((r) => {
      resolve = r as (value: unknown) => void;
    });
    return { promise, resolve: (value: unknown) => resolve?.(value) };
  }

  it('clears shop items and shows loading as soon as the Food lane is selected', async () => {
    const food = pending();
    fetchPublic
      .mockResolvedValueOnce(
        pageEnvelope([kettle], 40, [{ id: 'shop-store' }]) as never
      )
      .mockImplementationOnce(() => food.promise);

    const { result, rerender } = await renderLanes({ food_only: undefined });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.items.map((i) => i.id)).toEqual(['kettle-1']);

    await act(async () => {
      rerender({ food_only: true });
    });

    expect(result.current.items).toEqual([]);
    expect(result.current.matchedStores).toEqual([]);
    expect(result.current.loading).toBe(true);
    expect(result.current.total).toBe(0);

    await act(async () => {
      food.resolve(pageEnvelope([dish], 1));
    });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.items.map((i) => i.id)).toEqual(['dish-1']);
    expect(fetchPublic).toHaveBeenCalledTimes(2);
  });

  it('clears food items and shows loading as soon as the Shop lane is selected', async () => {
    const shop = pending();
    fetchPublic
      .mockResolvedValueOnce(pageEnvelope([dish], 1) as never)
      .mockImplementationOnce(() => shop.promise);

    const { result, rerender } = await renderLanes({ food_only: true });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.items.map((i) => i.id)).toEqual(['dish-1']);

    await act(async () => {
      rerender({ food_only: undefined });
    });

    expect(result.current.items).toEqual([]);
    expect(result.current.loading).toBe(true);

    await act(async () => {
      shop.resolve(pageEnvelope([kettle], 1));
    });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.items.map((i) => i.id)).toEqual(['kettle-1']);
  });

  it('clears food items when switching from Food to Exports', async () => {
    const exportsLane = pending();
    fetchPublic
      .mockResolvedValueOnce(pageEnvelope([dish], 1) as never)
      .mockImplementationOnce(() => exportsLane.promise);

    const { result, rerender } = await renderLanes({ food_only: true });
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      rerender({ food_only: undefined, export_only: true });
    });

    expect(result.current.items).toEqual([]);
    expect(result.current.loading).toBe(true);
  });
});

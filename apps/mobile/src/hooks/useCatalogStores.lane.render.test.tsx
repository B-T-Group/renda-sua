import { act, renderHook, waitFor } from '@testing-library/react-native';

jest.mock('../services/inventoryItemsApi', () => ({
  fetchPublicCatalogStores: jest.fn(),
  fetchAuthenticatedCatalogStores: jest.fn(),
}));

import { fetchPublicCatalogStores } from '../services/inventoryItemsApi';
import { useCatalogStores } from './useCatalogStores';

const fetchStores = jest.mocked(fetchPublicCatalogStores);

function pending() {
  let resolve: ((value: unknown) => void) | undefined;
  const promise = new Promise((r) => {
    resolve = r;
  });
  return { promise, resolve: (value: unknown) => resolve?.(value) };
}

describe('useCatalogStores food lane', () => {
  beforeEach(() => {
    fetchStores.mockReset();
  });

  it('shows loading as soon as Food turns the list on, and drops a late response after leaving', async () => {
    const food = pending();
    fetchStores.mockImplementation(() => food.promise as never);

    const { result, rerender } = await renderHook(
      ({ enabled, foodOnly }: { enabled: boolean; foodOnly: boolean }) =>
        useCatalogStores({ enabled, foodOnly, countryCode: 'CM' }),
      { initialProps: { enabled: false, foodOnly: false } }
    );
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.stores).toEqual([]);
    expect(fetchStores).not.toHaveBeenCalled();

    await act(async () => {
      rerender({ enabled: true, foodOnly: true });
    });
    expect(result.current.loading).toBe(true);
    expect(result.current.stores).toEqual([]);
    expect(fetchStores).toHaveBeenCalledWith(
      expect.objectContaining({ food_only: true, country_code: 'CM' }),
      expect.anything()
    );

    await act(async () => {
      rerender({ enabled: false, foodOnly: false });
    });
    expect(result.current.loading).toBe(false);
    expect(result.current.stores).toEqual([]);

    await act(async () => {
      food.resolve({
        success: true,
        message: 'ok',
        data: { stores: [{ id: 'resto-1', name: 'Chez Mama' }] },
      });
    });
    expect(result.current.stores).toEqual([]);
    expect(result.current.loading).toBe(false);
  });

  it('keeps the restaurants once the Food request succeeds, then clears them when the lane turns off', async () => {
    fetchStores.mockResolvedValue({
      success: true,
      message: 'ok',
      data: { stores: [{ id: 'resto-1', name: 'Chez Mama' }] },
    });
    const { result, rerender } = await renderHook(
      ({ enabled, foodOnly }: { enabled: boolean; foodOnly: boolean }) =>
        useCatalogStores({ enabled, foodOnly, countryCode: 'CM' }),
      { initialProps: { enabled: true, foodOnly: true } }
    );
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.stores).toEqual([{ id: 'resto-1', name: 'Chez Mama' }]);

    await act(async () => {
      rerender({ enabled: false, foodOnly: false });
    });
    expect(result.current.loading).toBe(false);
    expect(result.current.stores).toEqual([]);
  });
});

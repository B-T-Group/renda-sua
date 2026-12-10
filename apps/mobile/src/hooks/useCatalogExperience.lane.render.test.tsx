import { act, renderHook, waitFor } from '@testing-library/react-native';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: 'en' },
  }),
}));

jest.mock('../services/publicApiClient', () => ({
  publicApiGet: jest.fn(),
}));
jest.mock('../services/apiClient', () => ({
  api: { get: jest.fn() },
}));

import { publicApiGet } from '../services/publicApiClient';
import { useCatalogExperience } from './useCatalogExperience';

const fetchExperience = jest.mocked(publicApiGet);

function rail(id: string, productId: string) {
  return {
    id,
    type: 'PRODUCT_CAROUSEL',
    title: id,
    products: [{ id: productId }],
  };
}

function pending() {
  let resolve: ((value: unknown) => void) | undefined;
  const promise = new Promise((r) => {
    resolve = r;
  });
  return { promise, resolve: (value: unknown) => resolve?.(value) };
}

describe('useCatalogExperience lane switch', () => {
  beforeEach(() => {
    fetchExperience.mockReset();
  });

  it('drops the previous lane rails immediately and ignores a late response', async () => {
    const shop = pending();
    const food = pending();
    fetchExperience
      .mockImplementationOnce(() => shop.promise as never)
      .mockImplementationOnce(() => food.promise as never);

    const { result, rerender } = await renderHook(
      ({ surface }: { surface: 'all' | 'food' }) =>
        useCatalogExperience(true, false, 'CM', surface),
      { initialProps: { surface: 'all' as 'all' | 'food' } }
    );

    expect(result.current.modules).toEqual([]);
    expect(result.current.loading).toBe(true);

    await act(async () => {
      rerender({ surface: 'food' });
    });
    expect(result.current.modules).toEqual([]);
    expect(result.current.loading).toBe(true);
    expect(fetchExperience).toHaveBeenLastCalledWith(
      '/catalog/experience',
      expect.objectContaining({ surface: 'food', country_code: 'CM', language: 'en' })
    );

    await act(async () => {
      shop.resolve({ data: { modules: [rail('shop', 'kettle-1')] } });
    });
    expect(result.current.modules).toEqual([]);
    expect(result.current.loading).toBe(true);

    await act(async () => {
      food.resolve({
        data: {
          modules: [
            rail('food', 'dish-1'),
            { id: 'empty', type: 'PRODUCT_CAROUSEL', title: 'Empty', products: [] },
            { id: 'banner', type: 'BANNER', title: 'Banner', products: [{ id: 'x' }] },
          ],
        },
      });
    });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.modules.map((m) => m.id)).toEqual(['food']);
    expect(result.current.modules[0].products.map((p) => p.id)).toEqual(['dish-1']);
  });

  it('does not fetch when a disabled experience changes surface', async () => {
    const { result, rerender } = await renderHook(
      ({ surface }: { surface: 'all' | 'food' }) =>
        useCatalogExperience(false, false, 'CM', surface),
      { initialProps: { surface: 'all' as 'all' | 'food' } }
    );
    await act(async () => {
      rerender({ surface: 'food' });
    });
    expect(result.current.modules).toEqual([]);
    expect(result.current.loading).toBe(false);
    expect(fetchExperience).not.toHaveBeenCalled();
  });
});

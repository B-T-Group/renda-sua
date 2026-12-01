import { ProductGridProvider } from './product-grid.provider';
import type { CatalogExperienceContext } from '../catalog-experience.types';

function context(
  overrides: Partial<CatalogExperienceContext> = {}
): CatalogExperienceContext {
  return {
    language: 'en',
    layout: 'discovery',
    isReturning: false,
    surface: 'all',
    ...overrides,
  };
}

describe('ProductGridProvider lane query', () => {
  const provider = new ProductGridProvider();

  async function query(overrides: Partial<CatalogExperienceContext> = {}) {
    const module = await provider.build(context(overrides));
    return module.type === 'PRODUCT_GRID' ? module.source.query : {};
  }

  it('leaves the shop grid on the local catalog', async () => {
    await expect(query({ country: 'CM', state: 'Littoral' })).resolves.toEqual({
      country_code: 'CM',
      state: 'Littoral',
    });
    await expect(query({ country: '' })).resolves.toEqual({});
  });

  it('asks the food menu for meals only', async () => {
    await expect(query({ surface: 'food', country: 'CM' })).resolves.toEqual({
      country_code: 'CM',
      food_only: 'true',
    });
  });

  it('asks the export menu for exports only', async () => {
    await expect(query({ surface: 'export', state: 'Littoral' })).resolves.toEqual({
      state: 'Littoral',
      export_only: 'true',
    });
  });
});

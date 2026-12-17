import { BoostCatalogService } from './boost-catalog.service';

describe('BoostCatalogService', () => {
  const hasura = { executeQuery: jest.fn() };
  const config = { get: jest.fn(() => 'https://rendasua.com') };
  const service = new BoostCatalogService(hasura as never, config as never);

  beforeEach(() => jest.clearAllMocks());

  it('returns only the alcohol ids among the business candidates, scoped to the business', async () => {
    hasura.executeQuery.mockResolvedValue({
      business_inventory: [
        { id: 'beer', item: { name: 'Castel', item_sub_category: { name: 'Bières', item_category: { name: 'Boissons' } } } },
        { id: 'juice', item: { name: 'Jus de bissap', item_sub_category: { name: 'Jus', item_category: { name: 'Boissons' } } } },
      ],
    });
    await expect(service.alcoholRetailerIds('biz1')).resolves.toEqual(['beer']);
    const vars = hasura.executeQuery.mock.calls[0][1];
    expect(vars.where.business_location).toEqual({ business_id: { _eq: 'biz1' } });
    expect(vars.limit).toBe(5000);
  });

  it('previews up to 10 non-alcohol products of the business', async () => {
    hasura.executeQuery.mockResolvedValue({
      business_inventory: [
        { id: 'i1', computed_available_quantity: 2, item: { name: 'Sandals', item_images: [{ image_url: '/img/1.jpg' }] } },
        { id: 'i2', computed_available_quantity: 2, item: { name: 'Vodka', item_images: [{ image_url: 'https://img/2.jpg' }] } },
      ],
    });
    await expect(service.previewForBusiness('biz1')).resolves.toEqual({
      products: [{ inventory_id: 'i1', name: 'Sandals', image_url: 'https://rendasua.com/img/1.jpg' }],
    });
    expect(hasura.executeQuery.mock.calls[0][1]).toEqual({ businessId: 'biz1', limit: 40 });
  });
});

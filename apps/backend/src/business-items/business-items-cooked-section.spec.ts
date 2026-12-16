jest.mock('../business-images/business-images.service', () => ({
  BusinessImagesService: class BusinessImagesService {},
}));
jest.mock('../item-ai-review/item-ai-review.service', () => ({
  ItemAiReviewService: class ItemAiReviewService {},
}));
jest.mock('../merchant-lifecycle/merchant-lifecycle.service', () => ({
  MerchantLifecycleService: class MerchantLifecycleService {},
}));
jest.mock('../ai/ai.service', () => ({
  AiService: class AiService {},
}));

import { BusinessItemsService } from './business-items.service';

/** Cooked dishes may only use the fixed restaurant menu sections (Samuel, 2026-12-16). */
describe('BusinessItemsService cooked-dish subcategory clamp', () => {
  const tree = [
    {
      id: 30,
      name: 'Restaurant & Cooked Food',
      item_sub_categories: [
        { id: 268, name: 'Local Dishes', item_category_id: 30 },
        { id: 269, name: 'Grilled & BBQ', item_category_id: 30 },
        { id: 300, name: 'Main Dishes', item_category_id: 30 },
        { id: 301, name: 'Cuisine africaine', item_category_id: 30 },
      ],
    },
    {
      id: 7,
      name: 'Beverages',
      item_sub_categories: [{ id: 99, name: 'Wine', item_category_id: 7 }],
    },
  ];

  const createService = () => {
    const hasuraSystemService = {
      executeQuery: jest.fn(),
      executeMutation: jest.fn().mockResolvedValue({ insert_item_sub_categories_one: { id: 555 } }),
    };
    const categoriesService = { listCategoryTree: jest.fn().mockResolvedValue(tree) };
    const service = new BusinessItemsService(
      {} as any,
      hasuraSystemService as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      categoriesService as any,
      {} as any,
      { incrementGeneration: jest.fn() } as any,
      {} as any
    );
    const ensure = (cat: string, sub: string): Promise<number> =>
      (service as any).ensureSubCategoryId(cat, sub);
    return { ensure, hasuraSystemService };
  };

  it('maps EN/FR labels and aliases onto the fixed rows', async () => {
    const { ensure, hasuraSystemService } = createService();
    await expect(ensure('Restaurant & Cooked Food', 'Grills & BBQ')).resolves.toBe(269);
    await expect(ensure('Restaurant & Cooked Food', 'Plats principaux')).resolves.toBe(300);
    await expect(ensure('Restaurant & Cooked Food', 'Main Dishes')).resolves.toBe(300);
    expect(hasuraSystemService.executeMutation).not.toHaveBeenCalled();
  });

  it('never creates a free-text cooked subcategory (unknown text falls back to Local Dishes)', async () => {
    const { ensure, hasuraSystemService } = createService();
    await expect(ensure('Restaurant & Cooked Food', 'My special stews')).resolves.toBe(268);
    // A legacy AI-made row is not offered any more: it clamps onto the fixed list.
    await expect(ensure('Restaurant & Cooked Food', 'Cuisine africaine')).resolves.toBe(300);
    expect(hasuraSystemService.executeMutation).not.toHaveBeenCalled();
  });

  it('creates a missing fixed section row only under its own name', async () => {
    const { ensure, hasuraSystemService } = createService();
    await expect(ensure('Restaurant & Cooked Food', 'Accompagnements')).resolves.toBe(555);
    expect(hasuraSystemService.executeMutation.mock.calls[0][1]).toEqual({
      categoryId: 30,
      subCategoryName: 'Sides',
    });
  });

  it('leaves other categories alone', async () => {
    const { ensure } = createService();
    await expect(ensure('Beverages', 'Wine')).resolves.toBe(99);
  });
});

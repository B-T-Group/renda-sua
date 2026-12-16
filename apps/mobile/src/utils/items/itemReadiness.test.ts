import { describe, expect, it } from 'vitest';
import { itemReadiness } from './itemReadiness';
import type { BusinessCatalogItem } from '../../types/business/items';

const base: BusinessCatalogItem = {
  id: 'i1',
  name: 'Wax print tote bag',
  item_sub_category_id: 3,
  item_images: [{ id: 'img', image_url: 'https://x/a.jpg', image_type: 'main' }],
  price: 12500,
  business_inventories: [{ id: 'r', business_location_id: 'loc', quantity: 4 }],
};

describe('itemReadiness', () => {
  it('is complete when photos, basics, price and stock are set', () => {
    const r = itemReadiness(base);
    expect(r.doneCount).toBe(4);
    expect(r.complete).toBe(true);
    expect(r.canPublish).toBe(true);
  });

  it('blocks publishing without price or stock', () => {
    const r = itemReadiness({ ...base, price: undefined, business_inventories: [] });
    expect(r.steps.filter((s) => !s.done).map((s) => s.key)).toEqual(['price', 'stock']);
    expect(r.canPublish).toBe(false);
    expect(r.doneCount).toBe(2);
  });

  it('accepts a location price when the default price is empty', () => {
    const r = itemReadiness({
      ...base,
      price: undefined,
      business_inventories: [{ id: 'r', business_location_id: 'loc', quantity: 1, selling_price: 900 }],
    });
    expect(r.canPublish).toBe(true);
  });

  it('treats placeholder names and a missing sub category as unfinished basics', () => {
    expect(itemReadiness({ ...base, name: 'Untitled product' }).steps[1].done).toBe(false);
    expect(itemReadiness({ ...base, item_sub_category_id: undefined }).steps[1].done).toBe(false);
  });

  it('needs available units, not only reserved ones', () => {
    const r = itemReadiness({
      ...base,
      business_inventories: [{ id: 'r', business_location_id: 'loc', quantity: 2, reserved_quantity: 2 }],
    });
    expect(r.steps[3].done).toBe(false);
  });
});

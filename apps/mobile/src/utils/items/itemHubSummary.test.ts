import { describe, expect, it } from 'vitest';
import { itemHubSummary } from './itemHubSummary';
import type { BusinessCatalogItem } from '../../types/business/items';

const item: BusinessCatalogItem = {
  id: 'i1',
  name: 'Tote',
  price: 12500,
  item_sub_category: { id: 3, name: 'Totes', item_category: { id: 1, name: 'Bags' } },
  item_tags: [
    { tag_id: 'a', tag: { id: 'a', name: 'wax' } },
    { tag_id: 'b', tag: { id: 'b', name: 'cotton' } },
  ],
  item_images: [
    { id: '1', image_type: 'gallery' },
    { id: '2', image_type: 'main' },
  ],
  item_variants: [
    { id: 's', name: 'Small', price: 8500 },
    { id: 'l', name: 'Large', price: 12500 },
  ],
  pay_on_delivery_enabled: true,
  pay_at_pickup_enabled: true,
  business_inventories: [
    { id: 'p1', business_location_id: 'akwa', quantity: 0, selling_price: 12500 },
    { id: 'p2', business_location_id: 'bona', quantity: 0, selling_price: 13000 },
  ],
};

describe('itemHubSummary', () => {
  it('summarises each section', () => {
    const s = itemHubSummary(item);
    expect(s.photos).toEqual({ count: 2, coverSet: true });
    expect(s.basics).toEqual({ category: 'Bags', subCategory: 'Totes', tagCount: 2 });
    expect(s.price).toEqual({ from: 8500, optionCount: 2, hasLocationPrice: true });
    expect(s.delivery).toEqual({ pickup: true, shipping: false, payAtDelivery: true });
  });

  it('falls back to the default price when no location has one', () => {
    const s = itemHubSummary({ ...item, item_variants: [], business_inventories: [] });
    expect(s.price).toEqual({ from: 12500, optionCount: 0, hasLocationPrice: false });
  });

  it('returns null when nothing is priced', () => {
    expect(itemHubSummary({ id: 'x', name: 'x' }).price.from).toBeNull();
  });
});

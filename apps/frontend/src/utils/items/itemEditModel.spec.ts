import {
  basicsPayload,
  groupStockByLocation,
  itemHubSummary,
  itemReadiness,
  planPhotoSave,
  rowIsLow,
  stockTotals,
  type ItemEditLike,
} from './itemEditModel';

const loc = (id: string, name: string) => ({ id, name });
const variants = [
  { id: 'v-s', name: 'Small', price: 8500, sort_order: 1 },
  { id: 'v-l', name: 'Large', price: 12500, sort_order: 2 },
];
const live: ItemEditLike = {
  name: 'Wax tote',
  price: 12500,
  item_sub_category_id: 31,
  item_sub_category: { id: 31, name: 'Totes', item_category: { id: 3, name: 'Bags' } },
  item_images: [{ image_url: 'a', image_type: 'main' }, { image_url: 'b', image_type: 'gallery' }],
  item_tags: [{}, {}],
  item_variants: variants,
  business_inventories: [
    { business_location_id: 'a', business_location: loc('a', 'Akwa'), quantity: 0, selling_price: 12500 },
    { business_location_id: 'a', business_location: loc('a', 'Akwa'), item_variant_id: 'v-s', quantity: 6, reorder_point: 3 },
    { business_location_id: 'a', business_location: loc('a', 'Akwa'), item_variant_id: 'v-l', quantity: 8, reserved_quantity: 1, reorder_point: 3 },
    { business_location_id: 'b', business_location: loc('b', 'Bonapriso'), quantity: 0, selling_price: 13000 },
    { business_location_id: 'b', business_location: loc('b', 'Bonapriso'), item_variant_id: 'v-s', quantity: 2, reorder_point: 3 },
  ],
};

describe('groupStockByLocation', () => {
  it('folds option rows into their location, base option first', () => {
    const groups = groupStockByLocation(live);
    expect(groups.map((g) => g.locationName)).toEqual(['Akwa', 'Bonapriso']);
    expect(groups[0].options.map((o) => o.name)).toEqual([null, 'Small', 'Large']);
    expect(groups[0].available).toBe(13);
    expect(groups[1].lowCount).toBe(1);
  });

  it('keeps a location that only has option rows (older data)', () => {
    const groups = groupStockByLocation({
      item_variants: variants,
      business_inventories: [{ business_location_id: 'c', item_variant_id: 'v-s', quantity: 4 }],
    });
    expect(groups).toHaveLength(1);
    expect(groups[0].parent).toBeNull();
    expect(groups[0].active).toBe(true);
  });

  it('counts only active locations in totals', () => {
    const totals = stockTotals(
      groupStockByLocation({
        business_inventories: [
          { business_location_id: 'a', quantity: 3 },
          { business_location_id: 'b', quantity: 9, is_active: false },
        ],
      })
    );
    expect(totals).toEqual({ available: 3, reserved: 0, locations: 1, lowCount: 1 });
  });

  it('never flags zero or inactive rows as low', () => {
    expect(rowIsLow({ quantity: 0 })).toBe(false);
    expect(rowIsLow({ quantity: 2, is_active: false })).toBe(false);
    expect(rowIsLow({ quantity: 2 })).toBe(true);
  });
});

describe('itemReadiness', () => {
  it('needs price and stock to publish', () => {
    const r = itemReadiness({ ...live, price: 0, business_inventories: [] });
    expect(r.doneCount).toBe(2);
    expect(r.canPublish).toBe(false);
    expect(itemReadiness(live).complete).toBe(true);
  });

  it('treats placeholder names as unfinished basics', () => {
    const r = itemReadiness({ ...live, name: 'Article sans titre' });
    expect(r.steps.find((s) => s.key === 'basics')?.done).toBe(false);
  });

  it('accepts a cooked food item with an active location and no counted stock', () => {
    const r = itemReadiness({
      ...live,
      item_variants: [],
      is_cooked_food: true,
      business_inventories: [{ business_location_id: 'a', quantity: 0, selling_price: 2500 }],
    });
    expect(r.canPublish).toBe(true);
  });
});

describe('itemHubSummary', () => {
  it('summarises price from the lowest customer price and flags location prices', () => {
    const s = itemHubSummary(live);
    expect(s.price).toEqual({ from: 8500, optionCount: 2, hasLocationPrice: true });
    expect(s.stock.locations).toBe(2);
    expect(s.photos).toEqual({ count: 2, coverSet: true });
    expect(s.basics.tagCount).toBe(2);
  });
});

describe('planPhotoSave', () => {
  it('sets the cover before deleting', () => {
    expect(planPhotoSave('a', { coverId: 'b', deleted: ['a'] })).toEqual([
      { kind: 'cover', id: 'b' },
      { kind: 'delete', id: 'a' },
    ]);
  });
  it('never makes a deleted photo the cover', () => {
    expect(planPhotoSave('a', { coverId: 'b', deleted: ['b'] })).toEqual([{ kind: 'delete', id: 'b' }]);
  });
});

describe('basicsPayload', () => {
  it('sends the colour only when the drawer has a colour field, with none as null', () => {
    const v = { name: 'Tote', description: '', item_sub_category_id: 31, brand_id: null, model: '', sku: '', weight: '', weight_unit: 'g', dimensions: '' };
    expect(basicsPayload(v)).not.toHaveProperty('color');
    expect(basicsPayload({ ...v, color: '#0a4fb5' }).color).toBe('#0a4fb5');
    expect(basicsPayload({ ...v, color: '' }).color).toBeNull();
  });

  it('sends only basics fields, trimmed, with empty values as null', () => {
    const p = basicsPayload({
      name: ' Tote ',
      description: 'Nice',
      item_sub_category_id: 31,
      brand_id: '',
      model: ' ',
      sku: 'TB-1',
      weight: '450',
      weight_unit: 'g',
      dimensions: '',
    });
    expect(p).toEqual({
      name: 'TOTE',
      description: 'Nice',
      item_sub_category_id: 31,
      brand_id: null,
      model: null,
      sku: 'TB-1',
      weight: 450,
      weight_unit: 'g',
      dimensions: null,
    });
    expect(Object.keys(p)).not.toContain('price');
  });

  it('saves the name in capitals like the full item form', () => {
    const p = basicsPayload({
      name: '  Sac cabas en wax ',
      description: '',
      item_sub_category_id: 31,
      brand_id: null,
      model: '',
      sku: '',
      weight: '',
      weight_unit: 'g',
      dimensions: '',
    });
    expect(p.name).toBe('SAC CABAS EN WAX');
  });
});

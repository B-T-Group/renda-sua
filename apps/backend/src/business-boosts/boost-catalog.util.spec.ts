import {
  boostCatalogMessage,
  boostProductSetFilter,
  boostUrlTags,
  isAlcoholInventory,
  pickPreviewProducts,
  type BoostInventoryRow,
} from './boost-catalog.util';

const row = (id: string, name: string, extra: Partial<NonNullable<BoostInventoryRow['item']>> = {}, qty = 3): BoostInventoryRow => ({
  id,
  computed_available_quantity: qty,
  item: { name, item_images: [{ image_url: `https://img/${id}.jpg` }], ...extra },
});

describe('boost catalog helpers', () => {
  it('product set filter: the business label, minus alcohol by retailer id (deduped, sorted)', () => {
    expect(boostProductSetFilter('biz1')).toEqual({ custom_label_0: { eq: 'biz1' } });
    expect(boostProductSetFilter('biz1', ['inv-b', 'inv-a', 'inv-b', ''])).toEqual({
      and: [{ custom_label_0: { eq: 'biz1' } }, { retailer_id: { is_not_any: ['inv-a', 'inv-b'] } }],
    });
  });

  it('recognises alcohol by category, tax code or name', () => {
    expect(isAlcoholInventory(row('1', 'Castel 65cl', { item_sub_category: { name: 'Bières', item_category: { name: 'Boissons' } } }))).toBe(true);
    expect(isAlcoholInventory(row('2', 'Bouteille', { stripe_tax_code_id: 'txcd_41020003' }))).toBe(true);
    expect(isAlcoholInventory(row('3', 'Whisky 12 ans'))).toBe(true);
    expect(isAlcoholInventory(row('4', 'Ndolé'))).toBe(false);
  });

  it('names the business in the primary text and tags product URLs', () => {
    expect(boostCatalogMessage('  Chez   X ')).toBe('{{product.name}} · Chez X');
    expect(boostCatalogMessage('')).toBe('{{product.name}}');
    expect(boostUrlTags('b1')).toBe('utm_source=meta&utm_medium=paid&utm_campaign=boost_b1');
  });

  it('preview: never alcohol, in stock first, needs a photo and a name, capped', () => {
    const rows = [
      row('a', 'Out of stock dress', {}, 0),
      row('b', 'Vin rouge'),
      row('c', 'Sandals'),
      { id: 'd', item: { name: 'No photo', item_images: [] } },
      row('e', 'Bag'),
    ];
    expect(pickPreviewProducts(rows, { origin: 'https://rendasua.com', max: 2 })).toEqual([
      { inventory_id: 'c', name: 'Sandals', image_url: 'https://img/c.jpg' },
      { inventory_id: 'e', name: 'Bag', image_url: 'https://img/e.jpg' },
    ]);
  });
});

import { describe, expect, it } from 'vitest';
import {
  effectivePrice, lineIsLow, locationHasOwnPrices, locationStockDeleteIds, locationStockTotals,
  parseAmount, planPriceSave, planStockSave, priceDraftFrom, priceIssueFor, priceIssues, setBasePrice,
  setLineQuantity, setLocationActive, setLocationOverride, setOptionPrice, stepQuantity, stockDraftFrom,
  stockIssues,
} from './priceStockPlan';

const akwa = { id: 'loc-akwa', name: 'Akwa' };
const bona = { id: 'loc-bona', name: 'Bonapriso' };

const item = {
  price: 15000,
  item_variants: [
    { id: 'v-large', name: 'Large', price: 18000, sort_order: 2 },
    { id: 'v-small', name: 'Small', price: null, sort_order: 1 },
    { id: 'v-off', name: 'Old', price: 1, is_active: false },
  ],
  business_inventories: [
    {
      id: 'p-bona',
      business_location_id: bona.id,
      business_location: bona,
      item_variant_id: null,
      quantity: 4,
      reserved_quantity: 1,
      selling_price: 16000,
      is_active: true,
      variant_price_overrides: [{ item_variant_id: 'v-large', selling_price: 19000 }],
    },
    { id: 's-bona', business_location_id: bona.id, business_location: bona, item_variant_id: 'v-small', quantity: 2, reserved_quantity: 0, is_active: true },
    { id: 'p-akwa', business_location_id: akwa.id, business_location: akwa, item_variant_id: null, quantity: 10, reserved_quantity: 2, selling_price: 15000, is_active: true },
    { id: 's-akwa', business_location_id: akwa.id, business_location: akwa, item_variant_id: 'v-small', quantity: 3, reserved_quantity: 3, reorder_point: 2, is_active: true },
    { id: 'l-akwa', business_location_id: akwa.id, business_location: akwa, item_variant_id: 'v-large', quantity: 0, reserved_quantity: 0, is_active: true },
  ],
};

describe('parseAmount', () => {
  it('reads plain, spaced and comma amounts', () => {
    expect(parseAmount('15000')).toBe(15000);
    expect(parseAmount('15\u202f000')).toBe(15000);
    expect(parseAmount('2,5')).toBe(2.5);
    expect(parseAmount(' ')).toBeNull();
    expect(Number.isNaN(parseAmount('12a') as number)).toBe(true);
  });
});

describe('price draft', () => {
  it('starts from the item, active options and each location Default row', () => {
    const draft = priceDraftFrom(item);
    expect(draft.base).toBe('15000');
    expect(draft.options).toEqual({ 'v-small': '', 'v-large': '18000' });
    expect(draft.locations.map((l) => [l.locationName, l.inventoryId, l.base])).toEqual([
      ['Akwa', 'p-akwa', '15000'],
      ['Bonapriso', 'p-bona', '16000'],
    ]);
    expect(draft.locations[1].overrides).toEqual({ 'v-small': '', 'v-large': '19000' });
  });

  it('a new Default price flows to every location', () => {
    const draft = setBasePrice(priceDraftFrom(item), '17000');
    expect(draft.locations.map((l) => l.base)).toEqual(['17000', '17000']);
    expect(planPriceSave(item, draft)).toEqual([
      { kind: 'item', price: 17000 },
      { kind: 'location', inventoryId: 'p-akwa', sellingPrice: 17000 },
      { kind: 'location', inventoryId: 'p-bona', sellingPrice: 17000 },
    ]);
  });

  it('plans nothing when nothing changed', () => {
    expect(planPriceSave(item, priceDraftFrom(item))).toEqual([]);
  });

  it('plans option prices and cleared overrides', () => {
    let draft = setOptionPrice(priceDraftFrom(item), 'v-small', '12000');
    draft = setOptionPrice(draft, 'v-large', '');
    draft = setLocationOverride(draft, bona.id, 'v-large', '');
    draft = setLocationOverride(draft, akwa.id, 'v-small', '11000');
    expect(planPriceSave(item, draft)).toEqual([
      { kind: 'option', variantId: 'v-small', price: 12000 },
      { kind: 'option', variantId: 'v-large', price: null },
      { kind: 'overrides', inventoryId: 'p-akwa', overrides: [{ item_variant_id: 'v-small', selling_price: 11000 }] },
      { kind: 'overrides', inventoryId: 'p-bona', overrides: [{ item_variant_id: 'v-large', selling_price: null }] },
    ]);
  });

  it('works out what a customer pays', () => {
    const draft = priceDraftFrom(item);
    const [akwaPrice, bonaPrice] = draft.locations;
    expect(effectivePrice(draft, akwaPrice, null)).toBe(15000);
    expect(effectivePrice(draft, akwaPrice, 'v-small')).toBe(15000);
    expect(effectivePrice(draft, akwaPrice, 'v-large')).toBe(18000);
    expect(effectivePrice(draft, bonaPrice, 'v-large')).toBe(19000);
    expect(locationHasOwnPrices(draft, akwaPrice)).toBe(false);
    expect(locationHasOwnPrices(draft, bonaPrice)).toBe(true);
  });

  it('flags missing and bad prices', () => {
    let draft = setBasePrice(priceDraftFrom(item), '');
    draft = setOptionPrice(draft, 'v-small', '0');
    draft = setLocationOverride(draft, akwa.id, 'v-large', 'abc');
    const issues = priceIssues(draft);
    expect(priceIssueFor(issues, { kind: 'base' })).toBe('required');
    expect(priceIssueFor(issues, { kind: 'option', variantId: 'v-small' })).toBe('invalid');
    expect(priceIssueFor(issues, { kind: 'location', locationId: akwa.id })).toBe('required');
    expect(priceIssueFor(issues, { kind: 'override', locationId: akwa.id, variantId: 'v-large' })).toBe('invalid');
    expect(priceIssueFor(issues, { kind: 'option', variantId: 'v-large' })).toBeNull();
  });
});

describe('stock draft', () => {
  it('shows a Default line then each option, per location', () => {
    const draft = stockDraftFrom(item);
    expect(draft.map((l) => l.locationName)).toEqual(['Akwa', 'Bonapriso']);
    expect(draft[0].lines.map((l) => [l.name, l.rowId, l.quantity])).toEqual([
      [null, 'p-akwa', '10'],
      ['Small', 's-akwa', '3'],
      ['Large', 'l-akwa', '0'],
    ]);
    // Bonapriso has no Large row yet: shown, not editable.
    expect(draft[1].lines[2]).toMatchObject({ name: 'Large', rowId: null, quantity: '' });
    expect(draft[1].rowIds).toEqual(['s-bona', 'p-bona']);
  });

  it('only the Default line for an item without options', () => {
    const plain = { price: 500, item_variants: [], business_inventories: [item.business_inventories[2]] };
    expect(stockDraftFrom(plain)[0].lines).toHaveLength(1);
  });

  it('counts available, low and out per location', () => {
    const [akwaStock] = stockDraftFrom(item);
    expect(locationStockTotals(akwaStock)).toEqual({ available: 8, reserved: 5, lowCount: 0, outCount: 2 });
    const changed = setLineQuantity([akwaStock], akwa.id, 's-akwa', '5');
    expect(lineIsLow(changed[0].lines[1])).toBe(true);
  });

  it('plans changed quantities and the location switch', () => {
    let draft = setLineQuantity(stockDraftFrom(item), akwa.id, 'p-akwa', stepQuantity('10', 2));
    draft = setLocationActive(draft, bona.id, false);
    expect(planStockSave(item, draft)).toEqual([
      { inventoryId: 'p-akwa', patch: { quantity: 12 } },
      { inventoryId: 'p-bona', patch: { is_active: false } },
      { inventoryId: 's-bona', patch: { is_active: false } },
    ]);
    expect(planStockSave(item, stockDraftFrom(item))).toEqual([]);
  });

  it('refuses counts below what is reserved for orders', () => {
    let draft = setLineQuantity(stockDraftFrom(item), akwa.id, 'p-akwa', '1');
    draft = setLineQuantity(draft, akwa.id, 'l-akwa', '-1');
    expect(stockIssues(draft)).toEqual([
      { rowId: 'p-akwa', problem: 'belowReserved' },
      { rowId: 'l-akwa', problem: 'invalid' },
    ]);
    expect(stepQuantity('0', -1)).toBe('0');
  });

  it('removes a location by deleting only the Default row', () => {
    const draft = stockDraftFrom(item);
    expect(locationStockDeleteIds(draft[0])).toEqual(['p-akwa']);
    expect(locationStockDeleteIds(draft[1])).toEqual(['p-bona']);
  });

  it('falls back to option row ids when there is no Default row', () => {
    const loc = stockDraftFrom(item)[1];
    expect(locationStockDeleteIds({ ...loc, parentId: null, rowIds: ['s-bona'] })).toEqual(['s-bona']);
  });
});

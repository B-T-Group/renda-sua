import { describe, expect, it } from 'vitest';
import { FOOD_CATEGORY_NAME } from '../utils/foodAvailability';
import { buildInventoryItemsQuery, catalogStoresPath } from './inventoryItemsApi';

describe('buildInventoryItemsQuery', () => {
  it('asks for similar items together only when requested', () => {
    expect(buildInventoryItemsQuery({ cluster_similar: true }).get('cluster_similar')).toBe('true');
    expect(buildInventoryItemsQuery({ page: 1 }).get('cluster_similar')).toBeNull();
  });

  it('pins the cooked-food category when food_only is set', () => {
    const query = buildInventoryItemsQuery({ food_only: true, page: 1, limit: 25 });
    expect(query.get('food_only')).toBe('true');
    expect(query.get('category')).toBe(FOOD_CATEGORY_NAME);
  });

  it('does not add a category on the general marketplace list', () => {
    const query = buildInventoryItemsQuery({ page: 1, limit: 25 });
    expect(query.get('food_only')).toBeNull();
    expect(query.get('category')).toBeNull();
  });

  it('keeps an explicit subcategory filter on the Food tab', () => {
    const query = buildInventoryItemsQuery({
      food_only: true,
      subcategory: 'Grilled',
    });
    expect(query.get('category')).toBe(FOOD_CATEGORY_NAME);
    expect(query.get('subcategory')).toBe('Grilled');
  });

  it('sends export_only only when the export rail is requested', () => {
    expect(buildInventoryItemsQuery({ page: 1 }).get('export_only')).toBeNull();
    expect(
      buildInventoryItemsQuery({ export_only: false }).get('export_only')
    ).toBeNull();
    expect(
      buildInventoryItemsQuery({ export_only: true }).get('export_only')
    ).toBe('true');
  });
});

describe('buildInventoryItemsQuery origin_country', () => {
  it('sends origin_country only with export_only', () => {
    expect(
      buildInventoryItemsQuery({ export_only: true, origin_country: 'ca' }).get('origin_country')
    ).toBe('CA');
    expect(buildInventoryItemsQuery({ origin_country: 'CA' }).get('origin_country')).toBeNull();
    expect(buildInventoryItemsQuery({ export_only: true }).get('origin_country')).toBeNull();
  });
});

describe('catalogStoresPath', () => {
  it('asks for cooked-food locations when food_only is set', () => {
    const path = catalogStoresPath({ limit: 50, food_only: true, country_code: 'CM' });
    const query = new URLSearchParams(path.split('?')[1]);
    expect(query.get('food_only')).toBe('true');
    expect(query.get('country_code')).toBe('CM');
  });
});

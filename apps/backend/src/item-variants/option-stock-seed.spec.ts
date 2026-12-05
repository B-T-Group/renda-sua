import { readFileSync } from 'fs';
import { join } from 'path';
import {
  optionStockSeed,
  SELLABLE_PARENT_STOCK_GQL,
  sellableParentStockWhere,
  VariantInventoryService,
  type ParentStockRow,
} from './variant-inventory.service';

const MIGRATION = join(
  __dirname,
  '../../../hasura/migrations/Rendasua/20261204203000_seed_option_stock_on_location/up.sql'
);

function parent(overrides: Partial<ParentStockRow> = {}): ParentStockRow {
  return {
    id: 'parent',
    business_location_id: 'loc-new',
    item_id: 'item-1',
    item_variant_id: null,
    quantity: 10,
    reserved_quantity: 0,
    selling_price: 12500,
    unit_cost: 7000,
    reorder_point: 3,
    reorder_quantity: 6,
    is_active: true,
    ...overrides,
  };
}

/** What a shopper is offered for an option (same rule as the web and mobile clients). */
function shopperAvailable(variant: { available_quantity?: number | null }, parentAvailable: number) {
  return variant.available_quantity == null ? parentAvailable : Number(variant.available_quantity);
}

describe('optionStockSeed (first-order path and new-location trigger share this shape)', () => {
  it('starts the option with what the main row has available and nothing reserved', () => {
    expect(optionStockSeed(parent({ quantity: 8, reserved_quantity: 1 }), 'pack')).toEqual({
      business_location_id: 'loc-new',
      item_id: 'item-1',
      item_variant_id: 'pack',
      quantity: 7,
      reserved_quantity: 0,
      selling_price: 12500,
      unit_cost: 7000,
      reorder_point: 3,
      reorder_quantity: 6,
      is_active: true,
    });
  });

  it('never seeds negative stock and keeps an inactive location inactive', () => {
    const seed = optionStockSeed(parent({ quantity: 1, reserved_quantity: 3, is_active: false }), 'pack');
    expect(seed.quantity).toBe(0);
    expect(seed.reserved_quantity).toBe(0);
    expect(seed.is_active).toBe(false);
    expect(optionStockSeed(parent({ is_active: null }), 'pack').is_active).toBe(true);
  });

  it('matches the trigger SQL in the migration', () => {
    const sql = readFileSync(MIGRATION, 'utf8');
    expect(sql).toMatch(/AFTER INSERT ON public\.business_inventory/);
    expect(sql).toMatch(/WHEN \(NEW\.item_variant_id IS NULL\)/);
    expect(sql).toMatch(/GREATEST\(COALESCE\(NEW\.quantity, 0\) - COALESCE\(NEW\.reserved_quantity, 0\), 0\),\s*0,/);
    expect(sql).toMatch(/variant\.is_active IS DISTINCT FROM false/);
    expect(sql).toMatch(
      /ON CONFLICT \(business_location_id, item_id, item_variant_id\)\s+WHERE item_variant_id IS NOT NULL\s+DO NOTHING/
    );
    expect(sql).not.toMatch(/^\s*INSERT INTO public\.business_inventory[\s\S]*reserved_quantity,\s*NEW\.reserved_quantity/m);
  });
});

describe('/inventory-items catalog output with option rows seeded at location creation', () => {
  it('keeps the sellable-listing filter unchanged', () => {
    expect(sellableParentStockWhere).toEqual({
      _or: [
        { computed_available_quantity: { _gt: 0 } },
        {
          sibling_inventory: {
            item_variant_id: { _is_null: false },
            is_active: { _eq: true },
            can_sell_one: { _eq: true },
          },
        },
      ],
    });
    expect(SELLABLE_PARENT_STOCK_GQL.replace(/\s+/g, ' ').trim()).toBe(
      '_or: [ { computed_available_quantity: { _gt: 0 } } { sibling_inventory: { item_variant_id: { _is_null: false } is_active: { _eq: true } can_sell_one: { _eq: true } } } ]'
    );
  });

  async function catalogFor(rows: Array<{ item_variant_id: string; computed_available_quantity: number }>) {
    const small = { id: 'small', available_quantity: null as number | null };
    const large = { id: 'large', available_quantity: null as number | null };
    const listing = {
      business_location_id: 'loc-new',
      computed_available_quantity: 10,
      item: { id: 'item-1', item_variants: [small, large] },
    };
    const service = new VariantInventoryService({
      executeQuery: jest.fn().mockResolvedValue({
        business_inventory: rows.map((r) => ({ ...r, item_id: 'item-1', business_location_id: 'loc-new' })),
      }),
      executeMutation: jest.fn(),
    } as never);
    await service.attachAvailableQuantities([listing]);
    return [small, large].map((v) => shopperAvailable(v, listing.computed_available_quantity));
  }

  it('offers shoppers the same per-option stock as before (missing rows fell back to the main row)', async () => {
    const before = await catalogFor([]);
    const seeded = ['small', 'large'].map((id) => {
      const seed = optionStockSeed(parent({ quantity: 10, reserved_quantity: 0 }), id);
      return { item_variant_id: id, computed_available_quantity: seed.quantity - seed.reserved_quantity };
    });
    const after = await catalogFor(seeded);
    expect(after).toEqual(before);
    expect(after).toEqual([10, 10]);
  });

  it('a main row with open orders seeds the same available count shoppers already saw', async () => {
    const main = parent({ quantity: 10, reserved_quantity: 4 });
    const seed = optionStockSeed(main, 'small');
    expect(seed.quantity - seed.reserved_quantity).toBe(Number(main.quantity) - Number(main.reserved_quantity));
  });
});

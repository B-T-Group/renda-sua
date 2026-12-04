import { describe, expect, it } from 'vitest';
import { BASICS_FIELDS, pickPayload } from './itemBasicsPayload';

describe('pickPayload', () => {
  it('drops price, payment and visibility from a basics save', () => {
    const out = pickPayload(
      {
        name: 'Tote',
        description: 'Wax',
        price: 0,
        is_active: true,
        pay_on_delivery_enabled: false,
        min_order_quantity: 1,
        item_sub_category_id: 3,
        sku: null,
        weight: null,
      },
      BASICS_FIELDS
    );
    expect(out).toEqual({ name: 'Tote', description: 'Wax', item_sub_category_id: 3, sku: null, weight: null });
  });
});

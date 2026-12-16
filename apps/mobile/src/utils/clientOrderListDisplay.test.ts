import {
  orderBusinessLabel,
  orderItemSummary,
  orderListHeroImageUrl,
} from './clientOrderListDisplay';
import type { Order } from '../types/agent';

function order(partial: Partial<Order>): Order {
  return { id: 'o1', order_number: '100', ...partial } as Order;
}

describe('orderItemSummary', () => {
  it('returns the first line name', () => {
    expect(
      orderItemSummary(
        order({
          order_items: [
            { id: '1', quantity: 1, item_name: 'Camera', item: { name: 'Camera' } },
          ],
        } as never),
        (n) => `+${n} more`
      )
    ).toBe('Camera');
  });

  it('appends +N more for extra lines', () => {
    expect(
      orderItemSummary(
        order({
          order_items: [
            { id: '1', quantity: 1, item: { name: 'Lens' }, variant_name: '50mm' },
            { id: '2', quantity: 1, item: { name: 'Bag' } },
            { id: '3', quantity: 1, item: { name: 'Tripod' } },
          ],
        } as never),
        (n) => `+${n} more`
      )
    ).toBe('Lens · 50mm · +2 more');
  });
});

describe('orderBusinessLabel', () => {
  it('prefers business name over location', () => {
    expect(
      orderBusinessLabel(
        order({
          business: { name: 'Studio' } as never,
          business_location: { name: 'Counter' } as never,
        })
      )
    ).toBe('Studio');
  });
});

describe('orderListHeroImageUrl', () => {
  it('returns null when there are no images', () => {
    expect(orderListHeroImageUrl(order({ order_items: [] }))).toBeNull();
  });
});

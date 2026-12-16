import { businessOrderItemsAmount } from './business-order-amount.util';

describe('businessOrderItemsAmount', () => {
  it('legacy order 50935049: shows the item subtotal, not total_amount (39.20 + 0.99 service fee)', () => {
    expect(
      businessOrderItemsAmount({ pricing_version: 1, subtotal: 39.2 })
    ).toBe(39.2);
  });

  it('net-priced order: shows the business price, not the buyer subtotal with commission', () => {
    expect(
      businessOrderItemsAmount({
        pricing_version: 2,
        subtotal: 44,
        merchant_items_subtotal: 39.2,
      })
    ).toBe(39.2);
  });

  it('net-priced order without merchant subtotal: sums the business unit prices', () => {
    expect(
      businessOrderItemsAmount({
        pricing_version: 2,
        subtotal: 44,
        order_items: [
          { unit_price: 22, total_price: 44, merchant_unit_price: 19.6, quantity: 2 },
        ],
      })
    ).toBe(39.2);
  });

  it('legacy order without subtotal: sums line totals', () => {
    expect(
      businessOrderItemsAmount({
        subtotal: 0,
        order_items: [{ total_price: 5000, quantity: 1 }],
      })
    ).toBe(5000);
  });
});

import {
  buildDeliveryPayload,
  deliveryContext,
  deliveryErrors,
  deliveryValuesFromItem,
  type DeliveryValues,
} from './itemDeliveryForm';

const base = {
  currency: 'XAF',
  pay_at_pickup_enabled: true,
  pay_on_delivery_enabled: true,
  shipping_enabled: false,
  shipping_price: null,
  initial_deposit_enabled: false,
  initial_deposit_percent: null,
  min_order_quantity: 1,
  max_order_quantity: null,
  is_fragile: true,
  is_perishable: false,
  requires_special_handling: false,
  is_cooked_food: false,
  preparation_minutes: null,
  export_available: false,
  export_markets: [{ country_code: 'ga' }],
  item_sub_category: { item_category: { name: 'Bags' } },
};
const mm = deliveryContext(base, false);
const stripe = deliveryContext(base, true);
const values = (over: Partial<DeliveryValues> = {}): DeliveryValues => ({ ...deliveryValuesFromItem(base), ...over });

describe('deliveryValuesFromItem', () => {
  it('reads the stored settings, with export markets in capitals', () => {
    expect(values()).toMatchObject({ pickup: true, payAtDelivery: true, fragile: true, minQty: '1', maxQty: '', exportMarkets: ['GA'] });
  });
});

describe('deliveryErrors', () => {
  it('is empty for stored settings', () => {
    expect(deliveryErrors(values(), mm)).toEqual([]);
  });

  it('lists every problem at once, in screen order', () => {
    expect(
      deliveryErrors(values({ shipping: true, shippingPrice: '', deposit: true, depositPercent: '40', minQty: '0', maxQty: 'x' }), mm)
    ).toEqual(['shippingPrice', 'depositPercent', 'minQty', 'maxQty']);
  });

  it('accepts 0 for free shipping and rejects a max under the min', () => {
    expect(deliveryErrors(values({ shipping: true, shippingPrice: '0' }), mm)).toEqual([]);
    expect(deliveryErrors(values({ minQty: '3', maxQty: '2' }), mm)).toEqual(['maxQty']);
  });

  it('ignores the deposit and min for cooked food, and checks preparation time', () => {
    const food = values({ cookedFood: true, deposit: true, depositPercent: '99', minQty: '0', prepMinutes: '2000' });
    expect(deliveryErrors(food, mm)).toEqual(['prepMinutes']);
  });

  it('treats the restaurant category as food even without the switch', () => {
    const ctx = deliveryContext({ ...base, item_sub_category: { item_category: { name: 'Restaurant & Cooked Food' } } }, false);
    expect(deliveryErrors(values({ deposit: true, depositPercent: '' }), ctx)).toEqual([]);
  });
});

describe('buildDeliveryPayload', () => {
  it('sends only this section, without shipping price when shipping is off', () => {
    expect(buildDeliveryPayload(values({ maxQty: '5' }), mm)).toEqual({
      pay_at_pickup_enabled: true,
      shipping_enabled: false,
      initial_deposit_enabled: false,
      initial_deposit_percent: null,
      min_order_quantity: 1,
      max_order_quantity: 5,
      is_fragile: true,
      is_perishable: false,
      requires_special_handling: false,
      is_cooked_food: false,
      preparation_minutes: null,
      export_available: false,
      export_market_country_codes: [],
      pay_on_delivery_enabled: true,
    });
  });

  it('adds shipping, deposit and export markets when they are on', () => {
    const p = buildDeliveryPayload(
      values({ shipping: true, shippingPrice: '1500', deposit: true, depositPercent: '20', exportAvailable: true, exportMarkets: ['GA', 'CG'] }),
      mm
    );
    expect(p).toMatchObject({
      shipping_price: 1500,
      shipping_currency: 'XAF',
      initial_deposit_enabled: true,
      initial_deposit_percent: 20,
      export_available: true,
      export_market_country_codes: ['GA', 'CG'],
    });
  });

  it('forces food rules: no deposit, min 1, preparation time kept', () => {
    expect(
      buildDeliveryPayload(values({ cookedFood: true, deposit: true, depositPercent: '10', minQty: '4', prepMinutes: '25' }), mm)
    ).toMatchObject({ initial_deposit_enabled: false, initial_deposit_percent: null, min_order_quantity: 1, is_cooked_food: true, preparation_minutes: 25 });
  });

  it('on the Stripe rail sends the tax category and leaves pay at delivery alone', () => {
    const p = buildDeliveryPayload(values({ taxCodeId: 'txcd_99999999' }), stripe);
    expect(p).not.toHaveProperty('pay_on_delivery_enabled');
    expect(p['stripe_tax_code_id']).toBe('txcd_99999999');
  });
});

import { describe, expect, it } from 'vitest';
import type { BusinessCatalogItem } from '../../types/business/items';
import {
  buildDeliveryPayload,
  deliveryContext,
  deliveryErrors,
  deliveryValuesFromItem,
  type DeliveryContext,
  type DeliveryValues,
} from './itemDeliveryForm';

const item = (over: Partial<BusinessCatalogItem> = {}): BusinessCatalogItem => ({
  id: 'i1',
  name: 'Tote',
  currency: 'XAF',
  pay_at_pickup_enabled: true,
  shipping_enabled: false,
  pay_on_delivery_enabled: true,
  initial_deposit_enabled: false,
  min_order_quantity: 1,
  ...over,
});

const MM: DeliveryContext = { isFood: false, isStripeRail: false, currency: 'XAF' };
const values = (over: Partial<DeliveryValues> = {}): DeliveryValues => ({
  ...deliveryValuesFromItem(item()),
  ...over,
});

describe('deliveryValuesFromItem', () => {
  it('reads every field the editor owns', () => {
    const v = deliveryValuesFromItem(
      item({
        shipping_enabled: true,
        shipping_price: 1500,
        initial_deposit_enabled: true,
        initial_deposit_percent: 20,
        min_order_quantity: 2,
        max_order_quantity: 10,
        is_fragile: true,
        requires_special_handling: true,
        stripe_tax_code_id: 'txcd_1',
      })
    );
    expect(v).toEqual({
      pickup: true,
      shipping: true,
      shippingPrice: '1500',
      payAtDelivery: true,
      deposit: true,
      depositPercent: '20',
      minQty: '2',
      maxQty: '10',
      fragile: true,
      perishable: false,
      specialHandling: true,
      taxCodeId: 'txcd_1',
    });
  });

  it('defaults to min 1 and no max', () => {
    const v = deliveryValuesFromItem(item({ min_order_quantity: null, max_order_quantity: null }));
    expect(v.minQty).toBe('1');
    expect(v.maxQty).toBe('');
  });
});

describe('deliveryContext', () => {
  it('treats the cooked-food flag and the Food category as food', () => {
    expect(deliveryContext(item({ is_cooked_food: true }), false).isFood).toBe(true);
    const dish = item({
      item_sub_category: { id: 1, name: 'Plats', item_category: { id: 1, name: 'Restaurant & Cooked Food' } },
    });
    expect(deliveryContext(dish, false).isFood).toBe(true);
    expect(deliveryContext(item(), true)).toEqual({ isFood: false, isStripeRail: true, currency: 'XAF' });
  });
});

describe('deliveryErrors', () => {
  it('accepts the defaults', () => {
    expect(deliveryErrors(values(), MM)).toEqual([]);
  });

  it('needs a shipping price when shipping is on (0 is free shipping)', () => {
    expect(deliveryErrors(values({ shipping: true, shippingPrice: '' }), MM)).toEqual(['shippingPrice']);
    expect(deliveryErrors(values({ shipping: true, shippingPrice: '-5' }), MM)).toEqual(['shippingPrice']);
    expect(deliveryErrors(values({ shipping: true, shippingPrice: '0' }), MM)).toEqual([]);
  });

  it('keeps the deposit between 1 and 25 percent', () => {
    expect(deliveryErrors(values({ deposit: true, depositPercent: '' }), MM)).toEqual(['depositPercent']);
    expect(deliveryErrors(values({ deposit: true, depositPercent: '26' }), MM)).toEqual(['depositPercent']);
    expect(deliveryErrors(values({ deposit: true, depositPercent: '2.5' }), MM)).toEqual(['depositPercent']);
    expect(deliveryErrors(values({ deposit: true, depositPercent: '25' }), MM)).toEqual([]);
    expect(deliveryErrors(values({ deposit: true, depositPercent: '' }), { ...MM, isFood: true })).toEqual([]);
  });

  it('lists every problem at once', () => {
    expect(deliveryErrors(values({ shipping: true, shippingPrice: '', deposit: true, depositPercent: '40', maxQty: '0' }), MM)).toEqual([
      'shippingPrice',
      'depositPercent',
      'maxQty',
    ]);
  });

  it('checks the order limits', () => {
    expect(deliveryErrors(values({ minQty: '0' }), MM)).toEqual(['minQty']);
    expect(deliveryErrors(values({ minQty: 'abc' }), MM)).toEqual(['minQty']);
    expect(deliveryErrors(values({ minQty: '3', maxQty: '2' }), MM)).toEqual(['maxQty']);
    expect(deliveryErrors(values({ minQty: '3', maxQty: '3' }), MM)).toEqual([]);
    expect(deliveryErrors(values({ minQty: '0' }), { ...MM, isFood: true })).toEqual([]);
  });
});

describe('buildDeliveryPayload', () => {
  it('sends only this section’s fields', () => {
    const payload = buildDeliveryPayload(values({ maxQty: '5' }), MM);
    expect(payload).toEqual({
      pay_at_pickup_enabled: true,
      shipping_enabled: false,
      initial_deposit_enabled: false,
      initial_deposit_percent: null,
      min_order_quantity: 1,
      max_order_quantity: 5,
      is_fragile: false,
      is_perishable: false,
      requires_special_handling: false,
      pay_on_delivery_enabled: true,
    });
    for (const key of ['name', 'price', 'is_active', 'description', 'currency']) {
      expect(payload).not.toHaveProperty(key);
    }
  });

  it('adds the shipping price in the item currency', () => {
    expect(buildDeliveryPayload(values({ shipping: true, shippingPrice: '1500' }), MM)).toMatchObject({
      shipping_enabled: true,
      shipping_price: 1500,
      shipping_currency: 'XAF',
    });
  });

  it('sends the deposit percent only when the deposit is on', () => {
    expect(buildDeliveryPayload(values({ deposit: true, depositPercent: '20' }), MM)).toMatchObject({
      initial_deposit_enabled: true,
      initial_deposit_percent: 20,
    });
    expect(buildDeliveryPayload(values({ deposit: false, depositPercent: '20' }), MM)).toMatchObject({
      initial_deposit_enabled: false,
      initial_deposit_percent: null,
    });
  });

  it('turns the deposit off and keeps min 1 for cooked food', () => {
    const food = { ...MM, isFood: true };
    expect(buildDeliveryPayload(values({ deposit: true, depositPercent: '20', minQty: '4' }), food)).toMatchObject({
      initial_deposit_enabled: false,
      initial_deposit_percent: null,
      min_order_quantity: 1,
    });
  });

  it('leaves pay at delivery alone and sends the tax category on the Stripe rail', () => {
    const stripe = { ...MM, isStripeRail: true };
    const payload = buildDeliveryPayload(values({ payAtDelivery: false, taxCodeId: 'txcd_9' }), stripe);
    expect(payload).not.toHaveProperty('pay_on_delivery_enabled');
    expect(payload.stripe_tax_code_id).toBe('txcd_9');
    expect(buildDeliveryPayload(values({ taxCodeId: 'txcd_9' }), MM)).not.toHaveProperty('stripe_tax_code_id');
  });
});

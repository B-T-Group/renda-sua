jest.mock('../notifications/notifications.service', () => ({
  NotificationsService: class NotificationsService {},
}));
jest.mock('../accounts/accounts.service', () => ({
  AccountsService: class AccountsService {},
}));
jest.mock('../mobile-payments/give-change-payout.service', () => ({
  GiveChangePayoutService: class GiveChangePayoutService {},
}));
jest.mock('../stripe-payments/payment-routing.service', () => ({
  PaymentRoutingService: class PaymentRoutingService {},
}));
jest.mock('../stripe-payments/stripe-payout.service', () => ({
  StripePayoutService: class StripePayoutService {},
}));
jest.mock('../launch-promo/launch-promo.service', () => ({
  LaunchPromoService: class LaunchPromoService {},
}));
jest.mock('../merchant-lifecycle/merchant-lifecycle.service', () => ({
  MerchantLifecycleService: class MerchantLifecycleService {},
}));

import { CommissionsService } from './commissions.service';

describe('CommissionsService net pricing settlement (pricing_version 2)', () => {
  function createService(pricing: Record<string, unknown>) {
    const hasura = {
      executeQuery: jest.fn().mockResolvedValue({ orders_by_pk: pricing }),
      executeMutation: jest.fn().mockResolvedValue({}),
    };
    const launchPromo = {
      consumePromoOrder: jest.fn().mockResolvedValue(true),
      restorePromoOrder: jest.fn(),
      promoAvailableForBusiness: jest.fn().mockResolvedValue(false),
    };
    const service = new CommissionsService(
      {} as any,
      hasura as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      launchPromo as any
    );
    jest.spyOn(service, 'getRendasuaHQUser').mockResolvedValue({ id: 'hq-1' });
    jest.spyOn(service, 'getActivePartners').mockResolvedValue([
      { user_id: 'partner-1', item_commission: 10 } as any,
    ]);
    const pay = jest.spyOn(service as any, 'payCommission').mockResolvedValue(undefined);
    const legacy = jest.spyOn(service as any, 'settleItemCommissions');
    return { service, launchPromo, pay, legacy };
  }

  const order = {
    id: 'order-1',
    order_number: 'ORD-1',
    business_id: 'biz-1',
    business_location_id: 'loc-1',
    subtotal: 100,
    service_fee: 0.99,
    currency: 'CAD',
    business: { user_id: 'biz-user' },
  };

  const paid = (pay: jest.SpyInstance) =>
    pay.mock.calls.map((c) => [c[2], c[3], c[4]]);

  it('credits the saved business_net_total and the saved commission, never recomputed', async () => {
    const { service, pay, legacy } = createService({
      pricing_version: 2,
      merchant_items_subtotal: 88,
      commission_amount: 12,
      commission_rate_bps: 1200,
      commission_promo_applied: false,
      item_tax_amount: 13.18,
      business_net_total: 101.18,
    });
    await service.distributeItemCommissions(order);
    expect(legacy).not.toHaveBeenCalled();
    expect(paid(pay)).toEqual([
      ['partner', 'item_sale', 1.2],
      ['rendasua', 'item_sale', 10.8],
      ['business', 'order_subtotal', 101.18],
      ['rendasua', 'service_fee', 0.99],
    ]);
  });

  it('launch promo: no commission, the promo order is counted, business still gets its net', async () => {
    const { service, pay, launchPromo } = createService({
      pricing_version: 2,
      merchant_items_subtotal: 100,
      commission_amount: 0,
      commission_rate_bps: 0,
      commission_promo_applied: true,
      item_tax_amount: 0,
      business_net_total: 100,
    });
    await service.distributeItemCommissions(order);
    expect(launchPromo.consumePromoOrder).not.toHaveBeenCalled();
    expect(paid(pay)).toEqual([
      ['business', 'order_subtotal', 100],
      ['rendasua', 'service_fee', 0.99],
    ]);
  });

  it('credits each location wallet its share of a mixed-location order', async () => {
    const hasura = {
      executeQuery: jest.fn().mockImplementation((query: string) => {
        if (String(query).includes('OrderItemLocations')) {
          return Promise.resolve({
            order_items: [
              {
                quantity: 1,
                merchant_unit_price: 10000,
                business_inventory: { business_location_id: 'shop' },
              },
              {
                quantity: 1,
                merchant_unit_price: 10000,
                business_inventory: { business_location_id: 'resto' },
              },
            ],
          });
        }
        return Promise.resolve({
          orders_by_pk: {
            pricing_version: 2,
            merchant_items_subtotal: 20000,
            commission_amount: 1200,
            commission_rate_bps: 500,
            commission_promo_applied: false,
            item_tax_amount: 0,
            business_net_total: 20000,
          },
        });
      }),
      executeMutation: jest.fn().mockResolvedValue({}),
    };
    const service = new CommissionsService(
      {} as any,
      hasura as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      { consumePromoOrder: jest.fn(), restorePromoOrder: jest.fn() } as any
    );
    jest.spyOn(service, 'getRendasuaHQUser').mockResolvedValue({ id: 'hq-1' });
    jest.spyOn(service, 'getActivePartners').mockResolvedValue([]);
    const pay = jest.spyOn(service as any, 'payCommission').mockResolvedValue(undefined);

    await service.distributeItemCommissions({
      ...order,
      business_location_id: 'resto',
      currency: 'XAF',
      service_fee: 0,
    });

    const businessPays = pay.mock.calls
      .filter((call) => call[2] === 'business')
      .map((call) => [call[7], call[4]]);
    expect(businessPays).toEqual([
      ['shop', 10000],
      ['resto', 10000],
    ]);
  });

  it('legacy orders keep the legacy settlement', async () => {
    const { service, legacy } = createService({ pricing_version: 1 });
    legacy.mockResolvedValue(undefined);
    await service.distributeItemCommissions(order);
    expect(legacy).toHaveBeenCalled();
  });

  it('splits a string commission across two partners and keeps the rest for Rendasua', async () => {
    const { service, pay, legacy } = createService({
      pricing_version: '2',
      merchant_items_subtotal: '88.00',
      commission_amount: '12.00',
      commission_rate_bps: '1200',
      commission_promo_applied: false,
      item_tax_amount: '0',
      business_net_total: '88.00',
    });
    jest.spyOn(service, 'getActivePartners').mockResolvedValue([
      { user_id: 'partner-1', item_commission: 10 } as any,
      { user_id: 'partner-2', item_commission: 5 } as any,
    ]);
    await service.distributeItemCommissions(order);
    expect(legacy).not.toHaveBeenCalled();
    expect(paid(pay)).toEqual([
      ['partner', 'item_sale', 1.2],
      ['partner', 'item_sale', 0.6],
      ['rendasua', 'item_sale', 10.2],
      ['business', 'order_subtotal', 88],
      ['rendasua', 'service_fee', 0.99],
    ]);
    const commissionPaid = paid(pay)
      .filter((row) => row[1] === 'item_sale')
      .reduce((sum, row) => sum + Number(row[2]), 0);
    expect(commissionPaid).toBe(12);
  });

  it('rounds an XAF commission half-up before the partner cut', async () => {
    const { service, pay } = createService({
      pricing_version: 2,
      commission_amount: '12.5',
      commission_promo_applied: false,
      business_net_total: 1500,
    });
    await service.distributeItemCommissions({ ...order, currency: 'XAF', service_fee: 0 });
    expect(paid(pay)).toEqual([
      ['partner', 'item_sale', 1],
      ['rendasua', 'item_sale', 12],
      ['business', 'order_subtotal', 1500],
    ]);
  });

  it('does not pay commission or the business when those amounts are not positive', async () => {
    const { service, pay } = createService({
      pricing_version: 2,
      commission_amount: '-1',
      commission_promo_applied: false,
      business_net_total: '0',
    });
    await service.distributeItemCommissions(order);
    expect(service.getActivePartners).not.toHaveBeenCalled();
    expect(paid(pay)).toEqual([['rendasua', 'service_fee', 0.99]]);
  });

  it('pays nobody when Rendasua HQ is missing', async () => {
    const { service, pay } = createService({
      pricing_version: 2,
      commission_amount: 12,
      commission_promo_applied: false,
      business_net_total: 88,
    });
    jest.spyOn(service, 'getRendasuaHQUser').mockResolvedValue(null as any);
    await expect(service.distributeItemCommissions(order)).rejects.toThrow(
      'RendaSua HQ user not found'
    );
    expect(pay).not.toHaveBeenCalled();
  });
});

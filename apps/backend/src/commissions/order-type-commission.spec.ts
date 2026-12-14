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

import {
  getCommissionForBusinessAccountType,
  getItemCommissionBps,
  getItemCommissionPercent,
  listingCommissionBpsFor,
  PICKUP_COMMISSION_PERCENT,
  usesPickupCommission,
} from './business-account-type';
import { CommissionsService } from './commissions.service';
import {
  buildNetPricing,
  clientUnitPrice,
  commissionPercentToBps,
} from '../order-pricing/order-pricing.util';

const TIERS = ['STANDARD', 'PREMIUM', 'ELITE'] as const;
const AFRICA = ['CM', 'GA', 'TG', 'BJ', 'CI', 'CG', 'CD'];
const DELIVERY_RATES: Record<string, Record<string, number>> = {
  africa: { STANDARD: 7, PREMIUM: 12, ELITE: 15 },
  rest: { STANDARD: 12, PREMIUM: 15, ELITE: 20 },
};

describe('order-type commissions (getItemCommissionPercent)', () => {
  it('pickup rate is the 6 % constant', () => {
    expect(PICKUP_COMMISSION_PERCENT).toBe(6);
  });

  describe.each([...AFRICA, 'CA', 'US', 'Cameroon', null])('country %s', (country) => {
    const group = country && (AFRICA.includes(country) || country === 'Cameroon') ? 'africa' : 'rest';
    it.each(TIERS)('%s: delivery/shipping keep the plan rate, pickup/eat-in pay 6 %', (tier) => {
      const expected = DELIVERY_RATES[group][tier];
      for (const fulfillment of ['delivery', 'shipping', undefined, null, 'unknown']) {
        expect(getItemCommissionPercent({ accountType: tier, country, fulfillment })).toBe(expected);
      }
      expect(getItemCommissionPercent({ accountType: tier, country, fulfillment: 'delivery' })).toBe(
        getCommissionForBusinessAccountType(tier, country)
      );
      for (const fulfillment of ['pickup', 'eat_in']) {
        expect(getItemCommissionPercent({ accountType: tier, country, fulfillment })).toBe(6);
        expect(getItemCommissionBps({ accountType: tier, country, fulfillment })).toBe(600);
      }
    });
  });

  it('unknown tier falls back to STANDARD for delivery, still 6 % for pickup', () => {
    expect(getItemCommissionPercent({ accountType: 'GOLD', country: 'CM' })).toBe(7);
    expect(getItemCommissionPercent({ accountType: 'GOLD', country: 'CM', fulfillment: 'pickup' })).toBe(6);
  });

  it('usesPickupCommission: only pickup and eat_in', () => {
    expect(usesPickupCommission('pickup')).toBe(true);
    expect(usesPickupCommission('eat_in')).toBe(true);
    expect(usesPickupCommission('delivery')).toBe(false);
    expect(usesPickupCommission('shipping')).toBe(false);
    expect(usesPickupCommission(null)).toBe(false);
  });

  it('listingCommissionBpsFor keeps the row rate except for pickup', () => {
    expect(listingCommissionBpsFor(700, 'delivery')).toBe(700);
    expect(listingCommissionBpsFor('1500', 'shipping')).toBe(1500);
    expect(listingCommissionBpsFor(2000, 'pickup')).toBe(600);
    expect(listingCommissionBpsFor(null, 'pickup')).toBe(600);
    expect(listingCommissionBpsFor(null, 'delivery')).toBe(0);
  });
});

describe('pickup buyer price (gross-up, whole XAF, half-up)', () => {
  it('net 1,000 XAF: 1,075 for delivery at 7 %, 1,064 for pickup at 6 %', () => {
    expect(clientUnitPrice(1000, 700, 'XAF')).toBe(1075); // 1000 x 7/93 = 75.27 -> 75
    expect(clientUnitPrice(1000, 600, 'XAF')).toBe(1064); // 1000 x 6/94 = 63.83 -> 64
  });

  it('CAD: 10.00 net at 12 % delivery = 11.36, pickup 6 % = 10.64', () => {
    expect(clientUnitPrice(10, 1200, 'CAD')).toBe(11.36);
    expect(clientUnitPrice(10, 600, 'CAD')).toBe(10.64);
  });

  it('the business net is the same for delivery and pickup', () => {
    const line = { merchantUnitPrice: 1000, quantity: 3 };
    const delivery = buildNetPricing({ lines: [line], commissionRateBps: 700, promoApplied: false, currency: 'XAF' });
    const pickup = buildNetPricing({ lines: [line], commissionRateBps: 600, promoApplied: false, currency: 'XAF' });
    expect(delivery.merchantItemsSubtotal).toBe(3000);
    expect(pickup.merchantItemsSubtotal).toBe(3000);
    expect(delivery.commissionAmount).toBe(225);
    expect(pickup.commissionAmount).toBe(192);
    expect(pickup.clientItemsSubtotal).toBe(3192);
  });

  it('a migrated row anchored at the delivery rate is priced by formula at pickup', () => {
    const anchor = { legacy_client_price: 1076, legacy_commission_bps: 700 };
    expect(clientUnitPrice(1000, 700, 'XAF', anchor)).toBe(1076);
    expect(clientUnitPrice(1000, 600, 'XAF', anchor)).toBe(1064);
  });
});

describe('launch promo wins over the pickup rate', () => {
  it('promo: 0 commission and 0 rate on a pickup order', () => {
    const pricing = buildNetPricing({
      lines: [{ merchantUnitPrice: 1000, quantity: 2 }],
      commissionRateBps: getItemCommissionBps({ fulfillment: 'pickup' }),
      promoApplied: true,
      currency: 'XAF',
    });
    expect(pricing.commissionRateBps).toBe(0);
    expect(pricing.commissionAmount).toBe(0);
    expect(pricing.clientItemsSubtotal).toBe(2000);
  });
});

/** CommissionsService wired to a Hasura stub returning one business (plan + country). */
function serviceFor(accountType: string, country: string, promo = false) {
  const hasura = {
    executeQuery: jest.fn().mockImplementation(async (query: string) => {
      if (query.includes('GetDeliveryCommissionConfigs')) return { application_configurations: [] };
      if (query.includes('GetBusinessLocationAccountType')) {
        return {
          business_locations_by_pk: {
            business: {
              id: 'biz-1',
              account_type: accountType,
              business_locations: [{ address: { country } }],
              business_addresses: [],
            },
          },
        };
      }
      return {};
    }),
    executeMutation: jest.fn().mockResolvedValue({}),
  };
  const launchPromo = {
    promoAvailableForBusiness: jest.fn().mockResolvedValue(promo),
    consumePromoOrder: jest.fn().mockResolvedValue(promo),
    restorePromoOrder: jest.fn(),
    orderConsumedPromo: jest.fn().mockResolvedValue(false),
  };
  const portfolio = { accrue: jest.fn().mockResolvedValue(undefined) };
  const service = new CommissionsService(
    {} as any,
    hasura as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    launchPromo as any,
    portfolio as any
  );
  return { service, hasura, portfolio };
}

describe('checkout commission: preflight and order creation agree exactly', () => {
  const cases = TIERS.flatMap((tier) =>
    ['CM', 'CA'].flatMap((country) =>
      (['delivery', 'pickup', 'shipping'] as const).map((f) => [tier, country, f] as const)
    )
  );

  it.each(cases)('%s / %s / %s', async (tier, country, fulfillment) => {
    const { service } = serviceFor(tier, country);
    // Order creation: the rate resolveCheckoutCommission fixes on the order.
    const checkout = await service.resolveCheckoutCommission({
      businessLocationId: 'loc-1',
      businessId: 'biz-1',
      fulfillment,
    });
    const expectedPercent = getItemCommissionPercent({ accountType: tier, country, fulfillment });
    expect(checkout.commissionRateBps).toBe(commissionPercentToBps(expectedPercent));

    // Preflight: the listing row carries the SQL delivery rate (commission_bps).
    const sqlDeliveryBps = getCommissionForBusinessAccountType(tier, country) * 100;
    const preflightBps = listingCommissionBpsFor(sqlDeliveryBps, fulfillment);
    expect(preflightBps).toBe(checkout.commissionRateBps);

    for (const net of [1000, 1, 2499, 15750]) {
      for (const anchor of [null, { legacy_client_price: net + 80, legacy_commission_bps: sqlDeliveryBps }]) {
        const preflightUnit = clientUnitPrice(net, preflightBps, 'XAF', anchor);
        const created = buildNetPricing({
          lines: [{ merchantUnitPrice: net, quantity: 2, anchor }],
          commissionRateBps: checkout.commissionRateBps,
          promoApplied: checkout.promoApplied,
          currency: 'XAF',
        });
        expect(created.lines[0].clientUnitPrice).toBe(preflightUnit);
        expect(created.clientItemsSubtotal).toBe(preflightUnit * 2);
      }
    }
  });

  it('pickup with the launch promo: rate is the pickup rate, promo flag set (commission 0 at create)', async () => {
    const { service } = serviceFor('ELITE', 'CA', true);
    const checkout = await service.resolveCheckoutCommission({
      businessLocationId: 'loc-1',
      businessId: 'biz-1',
      fulfillment: 'pickup',
    });
    expect(checkout).toEqual({ commissionRateBps: 600, promoApplied: true });
  });

  it('no fulfillment given keeps the delivery rate (back-compat)', async () => {
    const { service } = serviceFor('PREMIUM', 'CM');
    const checkout = await service.resolveCheckoutCommission({ businessLocationId: 'loc-1', businessId: 'biz-1' });
    expect(checkout.commissionRateBps).toBe(1200);
  });
});

describe('partner and representative shares scale with the pickup commission', () => {
  function settleService(pricing: Record<string, unknown>) {
    const { service, hasura, portfolio } = serviceFor('STANDARD', 'CM');
    const businessLookup = hasura.executeQuery.getMockImplementation()!;
    hasura.executeQuery.mockImplementation(async (query: string, vars?: unknown) => {
      if (query.includes('OrderNetPricing')) return { orders_by_pk: pricing };
      return businessLookup(query, vars);
    });
    jest.spyOn(service, 'getRendasuaHQUser').mockResolvedValue({ id: 'hq-1' } as any);
    jest.spyOn(service, 'getActivePartners').mockResolvedValue([
      { user_id: 'partner-1', item_commission: 10 } as any,
    ]);
    jest.spyOn(service as any, 'portfolioCountry').mockResolvedValue('CM');
    const pay = jest.spyOn(service as any, 'payCommission').mockResolvedValue(undefined);
    return { service, pay, portfolio };
  }

  const order = {
    id: 'order-1',
    order_number: 'ORD-1',
    business_id: 'biz-1',
    business_location_id: 'loc-1',
    currency: 'XAF',
    service_fee: 0,
    business: { user_id: 'biz-user' },
  };

  it.each([
    ['delivery 7 %', 700, 3225, 225, 23, 202], // 22.5 rounds half-up
    ['pickup 6 %', 600, 3192, 192, 19, 173],
  ])('%s: partner keeps 10 % of the saved commission, HQ the rest, rep accrues on the saved rate', async (_l, bps, subtotal, commission, partner, hq) => {
    const { service, pay, portfolio } = settleService({
      pricing_version: 2,
      merchant_items_subtotal: 3000,
      commission_amount: commission,
      commission_rate_bps: bps,
      commission_promo_applied: false,
      item_tax_amount: 0,
      business_net_total: 3000,
    });
    await service.distributeItemCommissions({ ...order, subtotal });
    const calls = pay.mock.calls.map((c) => [c[2], c[3], c[4]]);
    expect(calls).toEqual([
      ['partner', 'item_sale', partner],
      ['rendasua', 'item_sale', hq],
      ['business', 'order_subtotal', 3000],
    ]);
    const accrued = portfolio.accrue.mock.calls[0][0];
    expect(accrued.itemCommission).toBeCloseTo((subtotal * bps) / 10000, 6);
  });

  it('legacy (pricing_version 1) rep accrual keeps the current plan rate', async () => {
    const { service, portfolio } = settleService({ pricing_version: 1 });
    jest.spyOn(service as any, 'settleItemCommissions').mockImplementation(async (o: any) => {
      await (service as any).recordPortfolioAccrual(o, false);
    });
    await service.distributeItemCommissions({ ...order, subtotal: 1000 });
    expect(portfolio.accrue.mock.calls[0][0].itemCommission).toBeCloseTo(70, 6);
  });
});

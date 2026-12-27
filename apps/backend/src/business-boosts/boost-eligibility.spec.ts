import { BadRequestException, NotFoundException } from '@nestjs/common';
import { PaymentRoutingService } from '../stripe-payments/payment-routing.service';
import { BoostLifecycleService } from './boost-lifecycle.service';
import { BoostPaymentService } from './boost-payment.service';
import { BusinessBoostsController } from './business-boosts.controller';
import { BusinessBoostsService } from './business-boosts.service';
import { assertBoostEligibility, loadBoostEligibility } from './boost-eligibility';

const BIZ = '22222222-2222-4222-8222-222222222222';
const BOOST = '11111111-1111-4111-8111-111111111111';
const NOW = new Date('2026-12-27T12:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;
const ago = (days: number) => new Date(NOW.getTime() - days * DAY).toISOString();

describe('boost eligibility', () => {
  let state: {
    exists: boolean;
    items: number;
    country: string | null;
    locationCountry: string | null;
    sales: Array<{ created_at: string; current_status: string }>;
    boosts: Array<{ id: string }>;
    boost: Record<string, any>;
  };
  let systems: Array<{ name: string; country: string }>;
  let hasura: { executeQuery: jest.Mock; executeMutation: jest.Mock };
  let routing: PaymentRoutingService;
  let service: BusinessBoostsService;

  beforeEach(() => {
    state = {
      exists: true,
      items: 5,
      country: 'CM',
      locationCountry: null,
      sales: [],
      boosts: [],
      boost: {},
    };
    systems = [
      { name: 'stripe', country: 'CA' },
      { name: 'stripe', country: 'US' },
      { name: 'stripe', country: 'FR' },
      { name: 'freemopay', country: 'CM' },
      { name: 'airtel', country: 'GA' },
      { name: 'fedapay', country: 'TG' },
    ];
    hasura = {
      executeQuery: jest.fn(async (q: string, v: any) => {
        if (q.includes('query BoostEligibility')) {
          if (!state.exists) return { businesses_by_pk: null };
          const sales = state.sales
            .filter((s) => !v.nonSale.includes(s.current_status))
            .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
          return {
            businesses_by_pk: {
              id: BIZ,
              user: { country: state.country },
              business_locations: [{ address: { country: state.locationCountry } }],
            },
            items_aggregate: { aggregate: { count: state.items } },
            supported_payment_systems: systems,
            ...(v.includeDashboard
              ? { orders: sales.slice(0, 1).map((s) => ({ created_at: s.created_at })), business_boosts: state.boosts }
              : {}),
          };
        }
        return { business_boosts_by_pk: { ...state.boost } };
      }),
      executeMutation: jest.fn().mockResolvedValue({}),
    };
    routing = new PaymentRoutingService(
      hasura as never,
      { get: jest.fn(() => ({ enabledCountries: ['CA', 'US', 'FR', 'DE'] })) } as never
    );
    service = new BusinessBoostsService(hasura as never, {} as never, routing);
  });

  const load = (includeDashboard = true) =>
    loadBoostEligibility(hasura as never, routing, BIZ, { includeDashboard, now: NOW });

  it.each([0, 4])('rejects a business with %i items', async (items) => {
    state.items = items;
    const e = await load();
    expect(e).toMatchObject({
      eligible: false,
      reason: 'not_enough_items',
      reasons: ['not_enough_items'],
      itemCount: items,
      minItemsRequired: 5,
      paymentSupported: true,
      suggestPromoteNoRecentSales: false,
    });
  });

  it.each([5, 6, 20])('allows a business with %i items', async (items) => {
    state.items = items;
    await expect(load()).resolves.toMatchObject({ eligible: true, reason: null, reasons: [], itemCount: items });
  });

  it.each(['CA', 'US', 'FR', 'CM', 'GA', 'cm'])('allows payment-supported country %s', async (country) => {
    state.country = country;
    await expect(load()).resolves.toMatchObject({
      eligible: true,
      paymentSupported: true,
      country: country.toUpperCase(),
    });
  });

  it.each(['TG', 'CD', 'CG', 'DE', 'PH', null])('rejects unsupported country %s', async (country) => {
    state.country = country;
    await expect(load()).resolves.toMatchObject({
      eligible: false,
      reason: 'payment_country_unsupported',
      paymentSupported: false,
      suggestPromoteNoRecentSales: false,
    });
  });

  it('rejects CM and GA when their Mobile Money systems are inactive', async () => {
    systems = systems.filter((s) => s.name === 'stripe');
    state.country = 'CM';
    await expect(load()).resolves.toMatchObject({ eligible: false, paymentSupported: false });
    state.country = 'GA';
    await expect(load()).resolves.toMatchObject({ eligible: false, paymentSupported: false });
  });

  it('uses the owner country first and falls back to the primary active location', async () => {
    state.country = 'TG';
    state.locationCountry = 'CA';
    await expect(load()).resolves.toMatchObject({ country: 'TG', eligible: false });
    state.country = null;
    state.locationCountry = 'Gabon';
    await expect(load()).resolves.toMatchObject({ country: 'GA', eligible: true });
  });

  it('reports both reasons when neither condition is met', async () => {
    state.country = 'CD';
    state.items = 1;
    await expect(load()).resolves.toMatchObject({
      eligible: false,
      reason: 'payment_country_unsupported',
      reasons: ['payment_country_unsupported', 'not_enough_items'],
    });
  });

  it('counts distinct non-deleted business items in one request', async () => {
    await load(false);
    expect(hasura.executeQuery).toHaveBeenCalledTimes(1);
    const [q, v] = hasura.executeQuery.mock.calls[0];
    expect(q).toContain('items_aggregate(where: { business_id: { _eq: $businessId }, status: { _eq: active } })');
    expect(v).toMatchObject({ businessId: BIZ, includeDashboard: false });
  });

  it('suggests promoting when the business has never sold', async () => {
    await expect(load()).resolves.toMatchObject({
      eligible: true,
      lastSaleAt: null,
      daysSinceLastSale: null,
      suggestPromoteNoRecentSales: true,
      hasExistingBoosts: false,
    });
  });

  it.each([0, 3, 14, 15])('does not suggest promoting after a sale %i days ago', async (days) => {
    state.sales = [{ created_at: ago(days), current_status: 'complete' }];
    await expect(load()).resolves.toMatchObject({
      lastSaleAt: ago(days),
      daysSinceLastSale: days,
      suggestPromoteNoRecentSales: false,
    });
  });

  it('suggests promoting when the latest sale is more than 15 days ago', async () => {
    state.sales = [
      { created_at: ago(40), current_status: 'complete' },
      { created_at: ago(16), current_status: 'delivered' },
    ];
    state.boosts = [{ id: BOOST }];
    await expect(load()).resolves.toMatchObject({
      lastSaleAt: ago(16),
      daysSinceLastSale: 16,
      suggestPromoteNoRecentSales: true,
      hasExistingBoosts: true,
    });
  });

  it('ignores unpaid, cancelled, failed and fully refunded orders', async () => {
    state.sales = ['pending_payment', 'cancelled', 'failed', 'refunded', 'refund_approved_full'].map(
      (current_status) => ({ created_at: ago(1), current_status })
    );
    state.sales.push({ created_at: ago(20), current_status: 'complete' });
    await expect(load()).resolves.toMatchObject({
      lastSaleAt: ago(20),
      suggestPromoteNoRecentSales: true,
    });
  });

  it('counts a confirmed cash order as a sale', async () => {
    state.sales = [{ created_at: ago(2), current_status: 'confirmed' }];
    await expect(load()).resolves.toMatchObject({ suggestPromoteNoRecentSales: false });
  });

  it('omits sales fields outside the dashboard', async () => {
    const e = await load(false);
    expect(e).not.toHaveProperty('suggestPromoteNoRecentSales');
    expect(e).not.toHaveProperty('lastSaleAt');
  });

  it('returns 404 for an unknown business', async () => {
    state.exists = false;
    await expect(load()).rejects.toBeInstanceOf(NotFoundException);
  });

  it('returns stable error codes with English and French messages', async () => {
    state.items = 2;
    let error: any;
    try {
      assertBoostEligibility(await load());
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(BadRequestException);
    expect(error.getResponse()).toMatchObject({
      success: false,
      code: 'BOOST_NOT_ENOUGH_ITEMS',
      itemCount: 2,
      minItemsRequired: 5,
      messages: { en: expect.stringContaining('5 items'), fr: expect.stringContaining('5 articles') },
    });

    state.country = 'TG';
    await expect(service.assertEligible(BIZ)).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'BOOST_PAYMENT_COUNTRY_UNSUPPORTED' }),
    });
  });

  describe('enforcement', () => {
    let payments: BoostPaymentService;
    let lifecycle: BoostLifecycleService;
    let meta: Record<string, jest.Mock>;

    beforeEach(() => {
      meta = {
        setStatus: jest.fn(),
        updateAdSetSchedule: jest.fn(),
        activate: jest.fn(),
        pause: jest.fn(),
      };
      payments = new BoostPaymentService(
        hasura as never, service, {} as never, meta as never, {} as never, routing,
        {} as never, {} as never, {} as never, {} as never, {} as never, {} as never
      );
      lifecycle = new BoostLifecycleService(meta as never, hasura as never, service, {} as never, {} as never);
    });

    it.each([
      ['fewer than 5 items', 4, 'CM'],
      ['an unsupported country', 8, 'TG'],
    ])('blocks starting or restarting a boost with %s', async (_label, items, country) => {
      state.items = items as number;
      state.country = country as string;
      const base = {
        id: BOOST, business_id: BIZ, currency: 'XAF', ad_budget_amount: 10000, fee_amount: 2000,
        total_amount: 12000, meta_spend_cad: 0, meta_spend_to_date_cad: 0, duration_days: 7,
        payment_reference: 'paid-ref', refund_amount: null, meta_campaign_id: 'c1', meta_adset_id: 's1',
        meta_ad_ids: ['a1'], updated_at: new Date().toISOString(),
      };

      await expect(service.createDraft({ businessId: BIZ, userId: 'u1', dto: { packageId: 'boost_7d' } })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.listPackagesForBusiness(BIZ)).rejects.toBeInstanceOf(BadRequestException);

      state.boost = { ...base, status: 'draft' };
      await expect(payments.initiatePayment({ businessId: BIZ, userId: 'u1', boostId: BOOST, method: 'wallet' })).rejects.toMatchObject({
        response: expect.objectContaining({ code: expect.stringMatching(/^BOOST_/) }),
      });

      state.boost = { ...base, status: 'rejected' };
      await expect(payments.resubmitRejected(BOOST, BIZ)).rejects.toMatchObject({
        response: expect.objectContaining({ code: expect.stringMatching(/^BOOST_/) }),
      });

      state.boost = { ...base, status: 'paused' };
      await expect(lifecycle.resume({ boostId: BOOST, businessId: BIZ })).rejects.toMatchObject({
        response: expect.objectContaining({ code: expect.stringMatching(/^BOOST_/) }),
      });

      state.boost = { ...base, meta_spend_cad: 23, status: 'completed' };
      await expect(payments.settleUnspent({ boostId: BOOST, businessId: BIZ, choice: 'extend' })).rejects.toMatchObject({
        response: expect.objectContaining({ code: expect.stringMatching(/^BOOST_/) }),
      });

      expect(hasura.executeMutation).not.toHaveBeenCalled();
      expect(meta.activate).not.toHaveBeenCalled();
      expect(meta.setStatus).not.toHaveBeenCalled();
      expect(meta.updateAdSetSchedule).not.toHaveBeenCalled();
    });

    it('still lets an ineligible business refund unspent budget', async () => {
      state.items = 0;
      state.boost = {
        id: BOOST, business_id: BIZ, status: 'completed', currency: 'XAF',
        ad_budget_amount: 10000, meta_spend_cad: 23, meta_spend_to_date_cad: 0,
      };
      const refund = jest.spyOn(payments as any, 'settleUnspentToWallet').mockResolvedValue({ choice: 'wallet' });
      await expect(payments.settleUnspent({ boostId: BOOST, businessId: BIZ, choice: 'wallet' })).resolves.toEqual({ choice: 'wallet' });
      expect(refund).toHaveBeenCalled();
    });

    it('exposes eligibility with the target and keeps history readable', async () => {
      state.items = 0;
      const scope = {
        resolveBoostScope: jest.fn(async () => ({ businessId: BIZ })),
        resolveBoostBusinessForId: jest.fn(async () => BIZ),
        getTarget: jest.fn(async () => ({ id: BIZ, name: 'Shop', locations: [] })),
      };
      const catalog = { previewForBusiness: jest.fn() };
      const controller = new BusinessBoostsController(
        service, catalog as never, {} as never, {} as never, payments,
        { getUser: jest.fn(async () => ({ id: 'u1', business: { id: BIZ } })) } as never,
        scope as never, lifecycle
      );
      await expect(controller.target()).resolves.toMatchObject({
        data: { id: BIZ, eligibility: { eligible: false, reason: 'not_enough_items' } },
      });
      await expect(controller.eligibility()).resolves.toMatchObject({ data: { eligible: false } });
      await expect(controller.catalogPreview()).rejects.toBeInstanceOf(BadRequestException);
      expect(catalog.previewForBusiness).not.toHaveBeenCalled();

      jest.spyOn(service, 'listForBusiness').mockResolvedValue([]);
      await expect(controller.list('10', '0', undefined, 'true')).resolves.toMatchObject({
        data: [],
        eligibility: { eligible: false },
      });
      state.boost = { id: BOOST, business_id: BIZ, status: 'completed' };
      await expect(controller.get(BOOST, 'true')).resolves.toMatchObject({
        data: { id: BOOST },
        eligibility: { eligible: false },
      });
    });
  });
});

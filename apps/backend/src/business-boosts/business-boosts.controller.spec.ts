import { ForbiddenException, HttpException, NotFoundException } from '@nestjs/common';
import { BoostScopeService } from './boost-scope.service';
import { BusinessBoostsController } from './business-boosts.controller';

const OWN = '22222222-2222-4222-8222-222222222222';
const OTHER = '33333333-3333-4333-8333-333333333333';
const MISSING = '44444444-4444-4444-8444-444444444444';
const BOOST = '55555555-5555-4555-8555-555555555555';
const LOC = '11111111-1111-4111-8111-111111111111';

async function status(p: Promise<unknown>): Promise<number> {
  try {
    await p;
    return 200;
  } catch (e) {
    if (e instanceof HttpException) return e.getStatus();
    throw e;
  }
}

describe('BusinessBoostsController (superuser on behalf of a business)', () => {
  const boosts = {
    assertEligible: jest.fn(async () => undefined),
    getEligibility: jest.fn(async () => ({ eligible: true })),
    listPackagesForBusiness: jest.fn(async (b: string) => [{ businessId: b }]),
    createDraft: jest.fn(async (p: any) => p),
    listForBusiness: jest.fn(async (b: string) => [{ business_id: b }]),
    getForBusiness: jest.fn(async (b: string, id: string) => ({ business_id: b, id })),
  };
  const catalog = { previewForBusiness: jest.fn(async (b: string) => ({ products: [], businessId: b })) };
  const insights = { getStatsForBusiness: jest.fn(async (b: string, id: string) => ({ business_id: b, id })) };
  const adPreview = { getForBusiness: jest.fn(async (b: string, id: string) => ({ business_id: b, id })) };
  const payments = {
    initiatePayment: jest.fn(async (p: any) => p),
    cancelUnpaidBoost: jest.fn(async (id: string, b: string) => ({ id, business_id: b, status: 'cancelled' })),
    refundRejected: jest.fn(async (id: string, b: string) => ({ id, business_id: b })),
    resubmitRejected: jest.fn(async (id: string, b: string) => ({ id, business_id: b })),
    settleUnspent: jest.fn(async (p: any) => p),
  };
  const lifecycle = {
    pause: jest.fn(async (p: any) => p),
    resume: jest.fn(async (p: any) => p),
  };
  const users = { getUser: jest.fn() };
  const hasura = { executeQuery: jest.fn() };
  const rbac = { getEffectiveAccess: jest.fn() };
  let controller: BusinessBoostsController;
  let superusers: Set<string>;
  let boostBusiness: string | null;

  const asOwner = () => users.getUser.mockResolvedValue({ id: 'owner-user', email: 'o@x', business: { id: OWN } });
  const asSuperuser = () => users.getUser.mockResolvedValue({ id: 'super-user', email: 's@x' });
  const asClient = () => users.getUser.mockResolvedValue({ id: 'client-user', email: 'c@x' });

  beforeEach(() => {
    jest.clearAllMocks();
    superusers = new Set(['super-user']);
    boostBusiness = OTHER;
    rbac.getEffectiveAccess.mockImplementation(async (id: string) => ({ isSuperuser: superusers.has(id) }));
    hasura.executeQuery.mockImplementation(async (q: string, v: any) => {
      if (q.includes('BoostOwnerBusiness')) return { business_boosts_by_pk: boostBusiness ? { id: v.id, business_id: boostBusiness } : null };
      if (q.includes('BoostTargetBusiness')) return { businesses_by_pk: v.businessId === MISSING ? null : { id: v.businessId, name: 'Blasong' } };
      if (q.includes('BoostTargetLocations')) return { business_locations: [] };
      return {};
    });
    const scope = new BoostScopeService(hasura as never, rbac as never);
    controller = new BusinessBoostsController(
      boosts as never, catalog as never, insights as never, adPreview as never, payments as never, users as never, scope, lifecycle as never
    );
  });

  describe('existing owner flows are unchanged', () => {
    it('packages / preview / list / target / create use the owner business and never look up RBAC', async () => {
      asOwner();
      await controller.packages();
      await controller.catalogPreview();
      await controller.list('10', '0');
      await controller.target();
      await controller.create({ businessLocationId: LOC, packageId: 'boost_3d' } as never);
      expect(boosts.listPackagesForBusiness).toHaveBeenCalledWith(OWN);
      expect(catalog.previewForBusiness).toHaveBeenCalledWith(OWN);
      expect(boosts.listForBusiness).toHaveBeenCalledWith(OWN, 10, 0);
      expect(boosts.createDraft).toHaveBeenCalledWith(expect.objectContaining({ businessId: OWN, userId: 'owner-user' }));
      expect(rbac.getEffectiveAccess).not.toHaveBeenCalled();
    });

    it('owner passing their own businessId behaves as before', async () => {
      asOwner();
      await controller.packages(OWN);
      expect(boosts.listPackagesForBusiness).toHaveBeenCalledWith(OWN);
    });

    it(':id routes pass the owner business', async () => {
      asOwner();
      boostBusiness = OWN;
      await controller.get(BOOST);
      await controller.stats(BOOST);
      await controller.pay(BOOST, { method: 'wallet' } as never);
      await controller.cancel(BOOST);
      await controller.remove(BOOST);
      await controller.refund(BOOST);
      await controller.resubmit(BOOST);
      await controller.unspent(BOOST, { choice: 'wallet' } as never);
      expect(boosts.getForBusiness).toHaveBeenCalledWith(OWN, BOOST);
      expect(insights.getStatsForBusiness).toHaveBeenCalledWith(OWN, BOOST);
      expect(payments.initiatePayment).toHaveBeenCalledWith(expect.objectContaining({ businessId: OWN, userId: 'owner-user' }));
      expect(payments.cancelUnpaidBoost).toHaveBeenCalledTimes(2);
      expect(payments.cancelUnpaidBoost).toHaveBeenCalledWith(BOOST, OWN);
      expect(payments.refundRejected).toHaveBeenCalledWith(BOOST, OWN);
      expect(payments.resubmitRejected).toHaveBeenCalledWith(BOOST, OWN);
      expect(payments.settleUnspent).toHaveBeenCalledWith({ boostId: BOOST, businessId: OWN, choice: 'wallet' });
    });

    it('user with no business and no businessId -> 403 as before', async () => {
      asClient();
      expect(await status(controller.packages())).toBe(403);
      expect(await status(controller.list())).toBe(403);
    });
  });

  describe('not allowed', () => {
    it('regular business user passing another businessId -> 403 on every business-level route', async () => {
      asOwner();
      expect(await status(controller.packages(OTHER))).toBe(403);
      expect(await status(controller.catalogPreview(OTHER))).toBe(403);
      expect(await status(controller.list(undefined, undefined, OTHER))).toBe(403);
      expect(await status(controller.target(OTHER))).toBe(403);
      expect(await status(controller.create({ businessLocationId: LOC, packageId: 'boost_3d', businessId: OTHER } as never))).toBe(403);
      expect(boosts.createDraft).not.toHaveBeenCalled();
    });

    it('regular user with no business passing a businessId -> 403', async () => {
      asClient();
      expect(await status(controller.packages(OTHER))).toBe(403);
      expect(await status(controller.target(OTHER))).toBe(403);
      expect(await status(controller.create({ businessLocationId: LOC, packageId: 'boost_3d', businessId: OTHER } as never))).toBe(403);
    });

    it('regular business user opening another business boost -> 403', async () => {
      asOwner();
      await expect(controller.get(BOOST)).rejects.toBeInstanceOf(ForbiddenException);
      await expect(controller.pay(BOOST, { method: 'wallet' } as never)).rejects.toBeInstanceOf(ForbiddenException);
      await expect(controller.cancel(BOOST)).rejects.toBeInstanceOf(ForbiddenException);
      expect(payments.initiatePayment).not.toHaveBeenCalled();
    });

    it('regular user with no business opening a boost -> 403', async () => {
      asClient();
      expect(await status(controller.get(BOOST))).toBe(403);
      expect(await status(controller.refund(BOOST))).toBe(403);
    });

    it('superuser passing a non-existent businessId -> 404', async () => {
      asSuperuser();
      await expect(controller.packages(MISSING)).rejects.toBeInstanceOf(NotFoundException);
      await expect(controller.target(MISSING)).rejects.toBeInstanceOf(NotFoundException);
      await expect(controller.create({ businessLocationId: LOC, packageId: 'boost_3d', businessId: MISSING } as never)).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('superuser with no business acting for another business', () => {
    beforeEach(() => asSuperuser());

    it('packages, catalog preview, list and target use the requested business', async () => {
      await controller.packages(OTHER);
      await controller.catalogPreview(OTHER);
      await controller.list('20', '0', OTHER);
      const target = await controller.target(OTHER);
      expect(boosts.listPackagesForBusiness).toHaveBeenCalledWith(OTHER);
      expect(catalog.previewForBusiness).toHaveBeenCalledWith(OTHER);
      expect(boosts.listForBusiness).toHaveBeenCalledWith(OTHER, 20, 0);
      expect(target).toEqual({ success: true, data: { id: OTHER, name: 'Blasong', default_location_id: null, locations: [], eligibility: { eligible: true } } });
    });

    it('create stores the target business and records the superuser as created_by_user_id', async () => {
      await controller.create({ businessLocationId: LOC, packageId: 'boost_7d', businessId: OTHER } as never);
      expect(boosts.createDraft).toHaveBeenCalledWith({
        businessId: OTHER,
        userId: 'super-user',
        dto: expect.objectContaining({ businessId: OTHER, businessLocationId: LOC }),
      });
    });

    it('view and stats resolve the boost business', async () => {
      await controller.get(BOOST);
      await controller.stats(BOOST);
      expect(boosts.getForBusiness).toHaveBeenCalledWith(OTHER, BOOST);
      expect(insights.getStatsForBusiness).toHaveBeenCalledWith(OTHER, BOOST);
    });

    it.each([
      ['wallet', {}],
      ['rail (card)', { stripe_payment_method: 'payment_sheet' }],
      ['rail (Mobile Money)', { phone_number: '+237690000000' }],
    ])('pay with %s uses the boost business (its wallet / rail / currency)', async (_label, extra) => {
      const method = (_label as string).startsWith('wallet') ? 'wallet' : 'rail';
      await controller.pay(BOOST, { method, ...(extra as object) } as never);
      expect(payments.initiatePayment).toHaveBeenCalledWith(
        expect.objectContaining({ businessId: OTHER, boostId: BOOST, method, userId: 'super-user', email: 's@x' })
      );
    });

    it('cancel, delete, refund, resubmit and unspent use the boost business', async () => {
      await controller.cancel(BOOST);
      await controller.remove(BOOST);
      await controller.refund(BOOST);
      await controller.resubmit(BOOST);
      await controller.unspent(BOOST, { choice: 'extend' } as never);
      expect(payments.cancelUnpaidBoost).toHaveBeenCalledTimes(2);
      expect(payments.cancelUnpaidBoost).toHaveBeenCalledWith(BOOST, OTHER);
      expect(payments.refundRejected).toHaveBeenCalledWith(BOOST, OTHER);
      expect(payments.resubmitRejected).toHaveBeenCalledWith(BOOST, OTHER);
      expect(payments.settleUnspent).toHaveBeenCalledWith({ boostId: BOOST, businessId: OTHER, choice: 'extend' });
    });

    it('unknown boost -> 404', async () => {
      boostBusiness = null;
      await expect(controller.get(BOOST)).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('pause / resume (owner or superuser on behalf)', () => {
    it('owner pause records paused_by business; owner resume uses the owner business', async () => {
      asOwner();
      boostBusiness = OWN;
      await controller.pause(BOOST);
      await controller.resume(BOOST);
      expect(lifecycle.pause).toHaveBeenCalledWith({ boostId: BOOST, businessId: OWN, by: 'business' });
      expect(lifecycle.resume).toHaveBeenCalledWith({ boostId: BOOST, businessId: OWN });
    });

    it('superuser pausing another business boost records paused_by superuser and uses that business', async () => {
      asSuperuser();
      boostBusiness = OTHER;
      await controller.pause(BOOST);
      await controller.resume(BOOST);
      expect(lifecycle.pause).toHaveBeenCalledWith({ boostId: BOOST, businessId: OTHER, by: 'superuser' });
      expect(lifecycle.resume).toHaveBeenCalledWith({ boostId: BOOST, businessId: OTHER });
    });

    it('superuser pausing their own business boost records paused_by business', async () => {
      users.getUser.mockResolvedValue({ id: 'super-user', email: 's@x', business: { id: OWN } });
      boostBusiness = OWN;
      await controller.pause(BOOST);
      expect(lifecycle.pause).toHaveBeenCalledWith({ boostId: BOOST, businessId: OWN, by: 'business' });
    });

    it('another business user cannot pause or resume (403)', async () => {
      asOwner();
      boostBusiness = OTHER;
      expect(await status(controller.pause(BOOST))).toBe(403);
      expect(await status(controller.resume(BOOST))).toBe(403);
      expect(lifecycle.pause).not.toHaveBeenCalled();
      expect(lifecycle.resume).not.toHaveBeenCalled();
    });
  });

  describe('GET :id/ad-preview', () => {
    it('owner gets the preview for their own boost', async () => {
      asOwner();
      boostBusiness = OWN;
      expect(await controller.adPreview(BOOST)).toEqual({ success: true, data: { business_id: OWN, id: BOOST } });
      expect(adPreview.getForBusiness).toHaveBeenCalledWith(OWN, BOOST);
    });

    it('superuser on behalf resolves the boost business', async () => {
      asSuperuser();
      boostBusiness = OTHER;
      await controller.adPreview(BOOST);
      expect(adPreview.getForBusiness).toHaveBeenCalledWith(OTHER, BOOST);
    });

    it('another business user is rejected (403) and Meta is never asked', async () => {
      asOwner();
      boostBusiness = OTHER;
      expect(await status(controller.adPreview(BOOST))).toBe(403);
      expect(adPreview.getForBusiness).not.toHaveBeenCalled();
    });

    it('a user with no business is rejected', async () => {
      asClient();
      boostBusiness = OTHER;
      expect(await status(controller.adPreview(BOOST))).toBeGreaterThanOrEqual(400);
      expect(adPreview.getForBusiness).not.toHaveBeenCalled();
    });
  });
});

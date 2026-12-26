jest.mock('../addresses/addresses.service', () => ({
  AddressesService: jest.fn(),
}));
jest.mock('../agents/agent-referrals.service', () => ({
  AgentReferralsService: jest.fn(),
}));
jest.mock('../business-referrals/business-referrals.service', () => ({
  BusinessReferralsService: jest.fn(),
}));
jest.mock('../notifications/notifications.service', () => ({
  NotificationsService: class NotificationsService {},
}));
jest.mock('../hasura/hasura-system.service', () => ({
  HasuraSystemService: jest.fn(),
}));
jest.mock('../hasura/hasura-user.service', () => ({
  HasuraUserService: jest.fn(),
}));
jest.mock('../merchant-lifecycle/merchant-lifecycle.service', () => ({
  MerchantLifecycleService: class MerchantLifecycleService {},
}));

import { UsersController } from './users.controller';

describe('GET /users/me business setup_complete & lifecycle fields', () => {
  let hasuraUserService: { getUser: jest.Mock; getUserId: jest.Mock };
  let businessContractsService: {
    ensureContractForBusiness: jest.Mock;
    hasValidSignedContract: jest.Mock;
  };
  let paymentRoutingService: {
    getUserCountryCode: jest.Mock;
    resolveRailForCountry: jest.Mock;
  };
  let stripeConnectService: { getByUserId: jest.Mock };
  let controller: UsersController;

  const ctx = { userId: 'user-1' } as any;
  const auth0User = {
    sub: 'auth0|user-1',
    email: 'merchant@example.com',
    email_verified: true,
  };

  function makeBusinessUser(businessOverrides: Record<string, unknown> = {}) {
    return {
      id: 'user-1',
      email: 'merchant@example.com',
      email_verified: true,
      phone_number: '+237600000001',
      phone_number_verified: true,
      first_name: 'Ada',
      last_name: 'Shop',
      active_persona: 'business',
      addresses: [{ country: 'CM', is_primary: true }],
      business: {
        id: 'biz-1',
        name: 'Ada Shop',
        lifecycle_status: 'active',
        can_accept_orders: true,
        ...businessOverrides,
      },
    };
  }

  beforeEach(() => {
    hasuraUserService = {
      getUser: jest.fn(),
      getUserId: jest.fn().mockReturnValue('user-1'),
    };
    businessContractsService = {
      ensureContractForBusiness: jest.fn().mockResolvedValue(undefined),
      hasValidSignedContract: jest.fn().mockResolvedValue(false),
    };
    paymentRoutingService = {
      getUserCountryCode: jest.fn().mockResolvedValue('CM'),
      resolveRailForCountry: jest.fn().mockResolvedValue('mobile_money'),
    };
    stripeConnectService = {
      getByUserId: jest.fn().mockResolvedValue(null),
    };
    controller = new UsersController(
      hasuraUserService as any,
      { executeMutation: jest.fn() } as any,
      { ensureAllowedRolesForPersonas: jest.fn().mockResolvedValue([]) } as any,
      {
        resolveCurrencyFromCountry: jest.fn().mockResolvedValue('XAF'),
        ensurePersonalAccount: jest.fn().mockResolvedValue(false),
      } as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      paymentRoutingService as any,
      businessContractsService as any,
      {
        getEffectiveAccess: jest.fn().mockResolvedValue({
          roles: [],
          permissions: [],
          isSuperuser: false,
          scopes: {},
          grants: [],
        }),
      } as any,
      {} as any,
      {} as any,
      { isEnabled: jest.fn().mockResolvedValue(false) } as any,
      { listActiveForUser: jest.fn(), resolve: jest.fn() } as any,
      stripeConnectService as any
    );
  });

  it('returns setup_complete=true for active Mobile Money/cash business without extra contract or Stripe queries', async () => {
    hasuraUserService.getUser.mockResolvedValue(makeBusinessUser());

    const res = await controller.getCurrentUser(ctx, auth0User);

    expect(res.user.business.lifecycle_status).toBe('active');
    expect(res.user.business.can_accept_orders).toBe(true);
    expect(res.user.business.setup_complete).toBe(true);
    expect(businessContractsService.hasValidSignedContract).not.toHaveBeenCalled();
    expect(stripeConnectService.getByUserId).not.toHaveBeenCalled();
  });

  it('returns setup_complete=false for incomplete Mobile Money business without signed contract', async () => {
    hasuraUserService.getUser.mockResolvedValue(
      makeBusinessUser({ lifecycle_status: 'created', can_accept_orders: false })
    );
    businessContractsService.hasValidSignedContract.mockResolvedValue(false);

    const res = await controller.getCurrentUser(ctx, auth0User);

    expect(res.user.business.lifecycle_status).toBe('created');
    expect(res.user.business.can_accept_orders).toBe(false);
    expect(res.user.business.setup_complete).toBe(false);
    expect(businessContractsService.hasValidSignedContract).toHaveBeenCalledWith('biz-1');
  });

  it('returns setup_complete=true for Mobile Money business with signed contract even before lifecycle recompute (no item required)', async () => {
    hasuraUserService.getUser.mockResolvedValue(
      makeBusinessUser({ lifecycle_status: 'onboarding', can_accept_orders: false })
    );
    businessContractsService.hasValidSignedContract.mockResolvedValue(true);

    const res = await controller.getCurrentUser(ctx, auth0User);

    expect(res.user.business.setup_complete).toBe(true);
  });

  it('returns setup_complete=true for suspended business on any rail (setup card hidden)', async () => {
    paymentRoutingService.resolveRailForCountry.mockResolvedValue('stripe');
    hasuraUserService.getUser.mockResolvedValue(
      makeBusinessUser({ lifecycle_status: 'suspended', can_accept_orders: false })
    );

    const res = await controller.getCurrentUser(ctx, auth0User);

    expect(res.user.business.setup_complete).toBe(true);
    expect(businessContractsService.hasValidSignedContract).not.toHaveBeenCalled();
    expect(stripeConnectService.getByUserId).not.toHaveBeenCalled();
  });

  it('returns setup_complete=true for active Stripe business with charges & payouts enabled', async () => {
    paymentRoutingService.resolveRailForCountry.mockResolvedValue('stripe');
    hasuraUserService.getUser.mockResolvedValue(
      makeBusinessUser({ lifecycle_status: 'active', can_accept_orders: true })
    );
    stripeConnectService.getByUserId.mockResolvedValue({
      charges_enabled: true,
      payouts_enabled: true,
    });

    const res = await controller.getCurrentUser(ctx, auth0User);

    expect(res.user.is_stripe_enabled).toBe(true);
    expect(res.user.business.setup_complete).toBe(true);
    expect(stripeConnectService.getByUserId).toHaveBeenCalledWith('user-1');
  });

  it('returns setup_complete=false for active Stripe business when Stripe Connect is incomplete', async () => {
    paymentRoutingService.resolveRailForCountry.mockResolvedValue('stripe');
    hasuraUserService.getUser.mockResolvedValue(
      makeBusinessUser({ lifecycle_status: 'active', can_accept_orders: true })
    );
    stripeConnectService.getByUserId.mockResolvedValue({
      charges_enabled: true,
      payouts_enabled: false,
    });

    const res = await controller.getCurrentUser(ctx, auth0User);

    expect(res.user.business.setup_complete).toBe(false);
  });

  it('skips Stripe Connect lookup when Stripe business contract is not signed yet', async () => {
    paymentRoutingService.resolveRailForCountry.mockResolvedValue('stripe');
    hasuraUserService.getUser.mockResolvedValue(
      makeBusinessUser({ lifecycle_status: 'created', can_accept_orders: false })
    );
    businessContractsService.hasValidSignedContract.mockResolvedValue(false);

    const res = await controller.getCurrentUser(ctx, auth0User);

    expect(res.user.business.setup_complete).toBe(false);
    expect(stripeConnectService.getByUserId).not.toHaveBeenCalled();
  });

  it('returns setup_complete=false when Stripe charges are off even if payouts are on', async () => {
    paymentRoutingService.resolveRailForCountry.mockResolvedValue('stripe');
    hasuraUserService.getUser.mockResolvedValue(
      makeBusinessUser({ lifecycle_status: 'active', can_accept_orders: true })
    );
    stripeConnectService.getByUserId.mockResolvedValue({
      charges_enabled: false,
      payouts_enabled: true,
    });

    const res = await controller.getCurrentUser(ctx, auth0User);

    expect(res.user.business.setup_complete).toBe(false);
  });

  it('fails closed when the contract or Stripe Connect lookup throws', async () => {
    hasuraUserService.getUser.mockResolvedValue(
      makeBusinessUser({ lifecycle_status: 'onboarding', can_accept_orders: false })
    );
    businessContractsService.hasValidSignedContract.mockRejectedValue(
      new Error('contract lookup failed')
    );

    const momo = await controller.getCurrentUser(ctx, auth0User);
    expect(momo.user.business.setup_complete).toBe(false);

    paymentRoutingService.resolveRailForCountry.mockResolvedValue('stripe');
    hasuraUserService.getUser.mockResolvedValue(
      makeBusinessUser({ lifecycle_status: 'active', can_accept_orders: true })
    );
    stripeConnectService.getByUserId.mockRejectedValue(new Error('stripe down'));

    const stripe = await controller.getCurrentUser(ctx, auth0User);
    expect(stripe.user.business.setup_complete).toBe(false);
  });
});

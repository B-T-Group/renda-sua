import { RepresentativeCompensationService } from './representative-compensation.service';
import {
  LEGACY_ONBOARDING_FIRST_SALE,
  ONBOARDING_X_FIRST_SALE,
} from './compensation-rules';

describe('RepresentativeCompensationService', () => {
  const hasuraSystemService = {
    executeQuery: jest.fn(),
    executeMutation: jest.fn(),
  };
  const paymentRoutingService = {
    getUserCountryCode: jest.fn(),
    resolveRailForUser: jest.fn(),
  };
  const configurationsService = {
    getConfigurationByKey: jest.fn(),
  };
  const referralPyramidService = {
    distributeReferralBonus: jest.fn(),
  };
  const accountsService = {
    findDepositByReference: jest.fn(),
    findDepositByReferenceId: jest.fn(),
    registerTransaction: jest.fn(),
  };

  let service: RepresentativeCompensationService;

  const snapshot = {
    businesses_by_pk: {
      id: 'biz-1',
      name: 'Shop',
      created_at: '2026-05-01T00:00:00.000Z',
      referred_by_agent_id: 'agent-1',
      referred_by_business_id: null,
      referring_agent: {
        id: 'agent-1',
        user_id: 'user-1',
        user: { first_name: 'Ada', last_name: 'Agent' },
      },
      referring_business: null,
      items_aggregate: { aggregate: { count: 12 } },
    },
  };

  beforeEach(() => {
    jest.clearAllMocks();
    service = new RepresentativeCompensationService(
      hasuraSystemService as never,
      paymentRoutingService as never,
      configurationsService as never,
      referralPyramidService as never,
      accountsService as never
    );
    paymentRoutingService.getUserCountryCode.mockResolvedValue('CM');
    paymentRoutingService.resolveRailForUser.mockResolvedValue('mobile_money');
    configurationsService.getConfigurationByKey.mockImplementation(
      async (key: string) => {
        if (key === 'business_referral_payout_enabled') {
          return { boolean_value: true, status: 'active' };
        }
        return null;
      }
    );
    referralPyramidService.distributeReferralBonus.mockResolvedValue({
      credited: 1,
      transactionIds: ['tx-1'],
    });
    hasuraSystemService.executeMutation.mockResolvedValue({
      insert_representative_compensation_events_one: {
        id: 'evt-1',
        reference_id: 'ref-1',
        status: 'pending',
      },
    });
  });

  function mockBusinessQueries(
    sales: Array<{
      id: string;
      subtotal: number;
      completedAt?: string;
      clientUserId?: string;
    }>,
    events: Array<Record<string, unknown>> = [],
    itemCount = 12
  ) {
    hasuraSystemService.executeQuery.mockImplementation(
      async (query: string) => {
        if (query.includes('CompensationBusiness')) {
          return {
            businesses_by_pk: {
              ...snapshot.businesses_by_pk,
              items_aggregate: { aggregate: { count: itemCount } },
            },
          };
        }
        if (query.includes('CompensationSales')) {
          return {
            orders: sales.map((sale) => ({
              id: sale.id,
              subtotal: sale.subtotal,
              currency: 'XAF',
              completed_at: sale.completedAt ?? '2026-05-10T00:00:00.000Z',
              client: { user_id: sale.clientUserId ?? 'client-user' },
            })),
          };
        }
        if (query.includes('CompensationEventsForBusiness')) {
          return { representative_compensation_events: events };
        }
        if (query.includes('LegacyReferralPayout')) {
          return { business_referral_payouts: [] };
        }
        if (
          query.includes('CompensationPersonalAccount') ||
          query.includes('CompensationBusinessAccount')
        ) {
          return { accounts: [{ id: 'acct-1' }] };
        }
        return {};
      }
    );
  }

  function stubSaleCredit() {
    accountsService.findDepositByReference.mockResolvedValue(null);
    accountsService.findDepositByReferenceId.mockResolvedValue(null);
    accountsService.registerTransaction.mockResolvedValue({
      success: true,
      transactionId: 'tx-sale',
    });
  }

  it.each([true, false])(
    'creates no legacy referral payouts when the old flag is %s, and still accrues portfolio commission',
    async (oldFlag) => {
      configurationsService.getConfigurationByKey.mockResolvedValue({
        boolean_value: oldFlag,
        status: 'active',
      });
      const commissions = {
        portfolioReplacesLegacy: jest.fn().mockResolvedValue(false),
        accruePortfolioForCompletedOrder: jest.fn(),
      };
      service = new RepresentativeCompensationService(
        hasuraSystemService as never,
        paymentRoutingService as never,
        configurationsService as never,
        referralPyramidService as never,
        accountsService as never,
        commissions as never
      );
      mockBusinessQueries([{ id: 'order-1', subtotal: 20000 }]);
      stubSaleCredit();

      await expect(
        service.evaluateForOrder('order-1', 'biz-1')
      ).resolves.toEqual({
        credited: 0,
        skipped: 1,
        failed: 0,
      });
      expect(commissions.accruePortfolioForCompletedOrder).toHaveBeenCalledWith(
        'order-1'
      );
      expect(hasuraSystemService.executeMutation).not.toHaveBeenCalled();
      expect(accountsService.registerTransaction).not.toHaveBeenCalled();
      expect(
        referralPyramidService.distributeReferralBonus
      ).not.toHaveBeenCalled();
    }
  );

  it('does not pay the retired business-to-business catalog bonus', async () => {
    hasuraSystemService.executeQuery.mockResolvedValue({
      businesses_by_pk: {
        ...snapshot.businesses_by_pk,
        lifecycle_status: 'active',
        referred_by_agent_id: null,
        referring_agent: null,
        referred_by_business_id: 'biz-ref',
        referring_business: {
          id: 'biz-ref',
          name: 'Referrer',
          user_id: 'user-2',
          user: { first_name: 'Ref', last_name: 'Business' },
        },
      },
    });

    await service.evaluateForBusiness('biz-1');

    expect(hasuraSystemService.executeMutation).not.toHaveBeenCalled();
    expect(
      referralPyramidService.distributeReferralBonus
    ).not.toHaveBeenCalled();
  });

  it.each(['pending', 'failed'])(
    'does not pay or rewrite existing %s fixed payout claims',
    async (status) => {
      mockBusinessQueries(
        [{ id: 'order-1', subtotal: 20000 }],
        [
          {
            id: 'evt-old',
            rule_code: ONBOARDING_X_FIRST_SALE,
            amount: 7500,
            status,
            triggering_order_id: 'order-1',
          },
        ]
      );
      stubSaleCredit();

      await service.evaluateForOrder('order-1', 'biz-1');
      await expect(service.sweepPending()).resolves.toEqual({
        credited: 0,
        skipped: 0,
        failed: 0,
      });
      await expect(service.previewPending()).resolves.toEqual([]);
      await expect(
        service.previewForReferrer({ agentId: 'agent-1', userId: 'user-1' })
      ).resolves.toEqual({
        payableCount: 0,
        amountPerReferral: 0,
        projectedAmount: 0,
        currency: 'XAF',
      });
      expect(hasuraSystemService.executeMutation).not.toHaveBeenCalled();
      expect(accountsService.registerTransaction).not.toHaveBeenCalled();
      expect(
        referralPyramidService.distributeReferralBonus
      ).not.toHaveBeenCalled();
    }
  );

  it('still reads historical compensation records', async () => {
    const historical = {
      rule_code: LEGACY_ONBOARDING_FIRST_SALE,
      amount: 7500,
      status: 'credited',
      currency: 'XAF',
    };
    hasuraSystemService.executeQuery.mockResolvedValue({
      representative_compensation_events: [historical],
    });

    await expect(service.listEvents({})).resolves.toEqual([historical]);
  });
});

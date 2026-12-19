jest.mock('../notifications/notifications.service', () => ({
  NotificationsService: class NotificationsService {},
}));
import { BusinessVerificationService } from './business-verification.service';

describe('BusinessVerificationService onboarding status (businessCreatedAt & firstPaidOrder)', () => {
  function makeService(overrides?: {
    rail?: 'mobile_money' | 'stripe';
    momoComplete?: boolean;
    firstPaidOrderRows?: Array<Record<string, unknown>>;
    createdAt?: string;
  }) {
    const rail = overrides?.rail ?? 'mobile_money';
    const hasuraUser = {
      getUser: jest.fn().mockResolvedValue({
        id: 'user-1',
        first_name: 'Amina',
        last_name: 'K',
        email: 'amina@example.com',
        business: {
          id: 'biz-1',
          name: 'Chez Amina',
          merchant_agreement_version: 'v2',
          merchant_agreement_accepted_at: '2026-12-01T00:00:00Z',
        },
      }),
      executeQuery: jest.fn().mockResolvedValue({ user_uploads: [] }),
    };
    const hasuraSystem = {
      executeQuery: jest.fn().mockResolvedValue({
        orders: overrides?.firstPaidOrderRows ?? [],
      }),
    };
    const merchantLifecycle = {
      recompute: jest.fn().mockResolvedValue(null),
      getBusinessSnapshot: jest.fn().mockResolvedValue({
        id: 'biz-1',
        lifecycle_status: 'active',
        is_storefront_visible: true,
        can_accept_orders: true,
        is_verified: false,
        created_at: overrides?.createdAt ?? '2026-12-01T00:00:00Z',
      }),
      getCatalogStep: jest.fn().mockResolvedValue({
        complete: true,
        hasLocation: true,
        hasActiveInventory: true,
      }),
      getLatestSuspension: jest.fn().mockResolvedValue(null),
    };
    const paymentRouting = {
      resolveRailForUser: jest.fn().mockResolvedValue(rail),
    };
    const stripeConnect = {
      getByUserId: jest.fn().mockResolvedValue(null),
    };
    const contracts = {
      getContractStatus: jest.fn().mockResolvedValue({
        complete: true,
        boldSignEnabled: false,
        version: 'v2',
        acceptedAt: '2026-12-01T00:00:00Z',
      }),
    };
    const mobilePhones = {
      getBusinessPhoneVerificationStep: jest.fn().mockResolvedValue({
        complete: overrides?.momoComplete ?? false,
        status: overrides?.momoComplete ? 'verified' : 'unverified',
      }),
    };
    const launchPromo = {
      getSlotForBusiness: jest.fn().mockResolvedValue(null),
    };

    const service = new BusinessVerificationService(
      hasuraUser as never,
      hasuraSystem as never,
      {} as never,
      {} as never,
      paymentRouting as never,
      stripeConnect as never,
      merchantLifecycle as never,
      contracts as never,
      mobilePhones as never,
      {} as never,
      launchPromo as never,
      {} as never
    );
    return { service, hasuraSystem };
  }

  it('returns businessCreatedAt and firstPaidOrder using merchant_items_subtotal when MoMo is unconfirmed', async () => {
    const { service, hasuraSystem } = makeService({
      rail: 'mobile_money',
      momoComplete: false,
      createdAt: '2026-12-05T10:00:00Z',
      firstPaidOrderRows: [
        {
          id: 'ord-1',
          order_number: 'ORD-1042',
          merchant_items_subtotal: 12500,
          subtotal: 15000,
          currency: 'XAF',
          created_at: '2026-12-10T12:00:00Z',
          business_location_id: 'loc-1',
          business_location: {
            phone: '+237677123456',
            mobile_payment_phone_id: 'phone-1',
            mobile_payment_phone: { phone_e164: '+237677123456' },
          },
        },
      ],
    });
    const status = await service.getStatus();
    expect(status.businessCreatedAt).toBe('2026-12-05T10:00:00Z');
    expect(status.firstPaidOrder).toEqual({
      id: 'ord-1',
      orderNumber: 'ORD-1042',
      amount: 12500,
      currency: 'XAF',
      paidAt: '2026-12-10T12:00:00Z',
      businessLocationId: 'loc-1',
      locationPhone: '+237677123456',
      mobilePaymentPhoneId: 'phone-1',
    });
    expect(hasuraSystem.executeQuery).toHaveBeenCalledTimes(1);
  });

  it('falls back to subtotal and the location phone when merchant_items_subtotal is missing', async () => {
    const { service } = makeService({
      firstPaidOrderRows: [
        {
          id: 'ord-2',
          order_number: 'ORD-1043',
          merchant_items_subtotal: null,
          subtotal: 15000,
          currency: 'XAF',
          created_at: '2026-12-11T12:00:00Z',
          business_location_id: 'loc-1',
          business_location: {
            phone: '+237600000000',
            mobile_payment_phone_id: null,
            mobile_payment_phone: null,
          },
        },
      ],
    });
    const status = await service.getStatus();
    expect(status.firstPaidOrder).toMatchObject({
      amount: 15000,
      locationPhone: '+237600000000',
      mobilePaymentPhoneId: null,
    });
  });

  it('returns firstPaidOrder null when the paid-order query throws', async () => {
    const { service, hasuraSystem } = makeService();
    hasuraSystem.executeQuery.mockRejectedValue(new Error('hasura down'));
    const status = await service.getStatus();
    expect(status.firstPaidOrder).toBeNull();
  });

  it('skips querying firstPaidOrder once MoMo phone is confirmed', async () => {
    const { service, hasuraSystem } = makeService({
      rail: 'mobile_money',
      momoComplete: true,
    });
    const status = await service.getStatus();
    expect(status.firstPaidOrder).toBeNull();
    expect(hasuraSystem.executeQuery).not.toHaveBeenCalled();
  });

  it('skips querying firstPaidOrder for Stripe-rail merchants', async () => {
    const { service, hasuraSystem } = makeService({
      rail: 'stripe',
    });
    const status = await service.getStatus();
    expect(status.firstPaidOrder).toBeNull();
    expect(hasuraSystem.executeQuery).not.toHaveBeenCalled();
  });
});

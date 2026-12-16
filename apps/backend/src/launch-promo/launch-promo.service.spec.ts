import { LaunchPromoService } from './launch-promo.service';

describe('LaunchPromoService', () => {
  const databaseService = { query: jest.fn() };
  const hasuraSystemService = { executeQuery: jest.fn() };
  const configurationsService = {
    getConfigurationByKey: jest.fn().mockResolvedValue({
      number_value: 15,
      status: 'active',
    }),
  };

  let service: LaunchPromoService;

  beforeEach(() => {
    jest.clearAllMocks();
    configurationsService.getConfigurationByKey.mockResolvedValue({
      number_value: 15,
      status: 'active',
    });
    service = new LaunchPromoService(
      databaseService as never,
      hasuraSystemService as never,
      configurationsService as never
    );
  });

  it('claims a slot when the DB function returns a row', async () => {
    databaseService.query.mockResolvedValue([
      {
        id: 'slot-1',
        business_id: 'biz-1',
        country_code: 'CM',
        status: 'claimed',
        orders_remaining: 15,
        claimed_at: new Date('2026-08-01T00:00:00Z'),
      },
    ]);

    const slot = await service.claimSlotIfAvailable('biz-1', 'cm');
    expect(slot?.businessId).toBe('biz-1');
    expect(slot?.ordersRemaining).toBe(15);
    expect(databaseService.query).toHaveBeenCalledWith(
      expect.stringContaining('claim_business_launch_promo_slot'),
      ['biz-1', 'CM']
    );
  });

  it('returns null when no slot is available', async () => {
    databaseService.query.mockResolvedValue([]);
    await expect(service.claimSlotIfAvailable('biz-1', 'CM')).resolves.toBeNull();
  });

  it('consumes a promo order when the DB function returns a row', async () => {
    databaseService.query.mockResolvedValue([{ id: 'slot-1' }]);
    await expect(service.consumePromoOrder('biz-1', 'order-1')).resolves.toBe(
      true
    );
    expect(databaseService.query).toHaveBeenCalledWith(
      expect.stringContaining('consume_business_launch_promo_order'),
      ['biz-1', 'order-1']
    );
  });

  it('does not apply promo when consume returns empty', async () => {
    databaseService.query.mockResolvedValue([]);
    await expect(service.consumePromoOrder('biz-1', 'order-1')).resolves.toBe(
      false
    );
  });

  describe('getPublicSummaryForCountry', () => {
    it('returns null for a blank country without reading config', async () => {
      await expect(service.getPublicSummaryForCountry('  ')).resolves.toBeNull();
      await expect(service.getPublicSummaryForCountry(null)).resolves.toBeNull();
      expect(configurationsService.getConfigurationByKey).not.toHaveBeenCalled();
    });

    it('uppercases the country and keeps a configured zero', async () => {
      configurationsService.getConfigurationByKey.mockImplementation(
        async (key: string) => {
          if (key === 'launch_promo_zero_commission_orders') {
            return { status: 'active', number_value: 0 };
          }
          return { status: 'active', number_value: '30' };
        }
      );

      await expect(service.getPublicSummaryForCountry(' cm ')).resolves.toEqual({
        zeroCommissionOrders: 0,
        identificationWindowDays: 30,
      });
      expect(configurationsService.getConfigurationByKey).toHaveBeenCalledWith(
        'launch_promo_zero_commission_orders',
        'CM'
      );
    });

    it('hides the promo when a number is missing, inactive, or unread', async () => {
      configurationsService.getConfigurationByKey.mockImplementation(
        async (key: string) => {
          if (key === 'launch_promo_identification_window_days') {
            return { status: 'active', number_value: null };
          }
          return { status: 'active', number_value: 15 };
        }
      );
      await expect(service.getPublicSummaryForCountry('CM')).resolves.toBeNull();

      configurationsService.getConfigurationByKey.mockResolvedValue({
        status: 'inactive',
        number_value: 15,
      });
      await expect(service.getPublicSummaryForCountry('CM')).resolves.toBeNull();

      configurationsService.getConfigurationByKey.mockRejectedValue(
        new Error('config down')
      );
      await expect(service.getPublicSummaryForCountry('CM')).resolves.toBeNull();
    });
  });
});

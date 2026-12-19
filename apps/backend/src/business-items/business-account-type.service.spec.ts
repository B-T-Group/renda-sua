import { NotFoundException } from '@nestjs/common';
import { BusinessAccountTypeService } from './business-account-type.service';

describe('BusinessAccountTypeService', () => {
  const makeService = (business: any, countryCode: string | null = 'CM', rates?: { itemPercent: number; restaurantPercent: number }) => {
    const hasuraSystemService = {
      executeQuery: jest.fn().mockResolvedValue({
        businesses: business ? [business] : [],
        businesses_by_pk: business ?? null,
      }),
    };
    const agreementProvider = {
      getBusinessCountryCode: jest.fn().mockResolvedValue(countryCode),
    };
    const commissionConfigService = rates
      ? { getRatesForCountry: jest.fn().mockResolvedValue(rates) }
      : undefined;
    return new BusinessAccountTypeService(
      hasuraSystemService as any,
      agreementProvider as any,
      commissionConfigService as any
    );
  };

  it('returns STANDARD with 7% item rate for non-restaurant CM business across all fulfillment types', async () => {
    const svc = makeService(
      { id: 'biz-1', account_type: 'STANDARD', business_locations: [{ is_restaurant: false }] },
      'CM'
    );
    const res = await svc.getCurrentForUser('user-1');
    expect(res).toEqual({
      accountType: 'STANDARD',
      commissionPercentage: 7,
      pickupCommissionPercentage: 7,
      itemCommissionPercentage: 7,
      restaurantCommissionPercentage: 5,
      isRestaurant: false,
      lockedUntil: null,
      countryCode: 'CM',
      plans: [{ id: 'STANDARD', commissionPercent: 7 }],
    });
  });

  it('returns 5% restaurant rate for restaurant locations in Canada', async () => {
    const svc = makeService(
      { id: 'biz-2', account_type: 'STANDARD', business_locations: [{ is_restaurant: true }] },
      'CA',
      { itemPercent: 12, restaurantPercent: 5 }
    );
    const res = await svc.getCurrentForUser('user-2');
    expect(res).toEqual({
      accountType: 'STANDARD',
      commissionPercentage: 5,
      pickupCommissionPercentage: 5,
      itemCommissionPercentage: 12,
      restaurantCommissionPercentage: 5,
      isRestaurant: true,
      lockedUntil: null,
      countryCode: 'CA',
      plans: [{ id: 'STANDARD', commissionPercent: 12 }],
    });
  });

  it('throws NotFoundException when the business cannot be found', async () => {
    const svc = makeService(null, 'CM');
    await expect(svc.getCurrentForUser('missing-user')).rejects.toThrow(NotFoundException);
  });
});

import { MarketplacePublicService } from './marketplace-public.service';

describe('MarketplacePublicService', () => {
  describe('getBusinessPricing', () => {
    const makeService = (rates?: { itemPercent: number; restaurantPercent: number }) =>
      new MarketplacePublicService(
        {} as any,
        undefined,
        rates ? ({ getRatesForCountry: jest.fn().mockResolvedValue(rates) } as any) : undefined
      );

    it('returns Africa item/restaurant rates and null launch promo for CM', async () => {
      const service = makeService({ itemPercent: 7, restaurantPercent: 5 });
      const res = await service.getBusinessPricing('CM');
      expect(res).toEqual({
        countryCode: 'CM',
        itemCommissionPercent: 7,
        restaurantCommissionPercent: 5,
        plans: [{ id: 'STANDARD', commissionPercent: 7 }],
        launchPromo: null,
      });
    });

    it('returns Canada item rate (12%), restaurant rate (5%), and null promo for CA', async () => {
      const service = makeService({ itemPercent: 12, restaurantPercent: 5 });
      const res = await service.getBusinessPricing('CA');
      expect(res).toEqual({
        countryCode: 'CA',
        itemCommissionPercent: 12,
        restaurantCommissionPercent: 5,
        plans: [{ id: 'STANDARD', commissionPercent: 12 }],
        launchPromo: null,
      });
    });

    it('falls back to default rates when countryCode is missing', async () => {
      const service = makeService();
      const res = await service.getBusinessPricing(undefined);
      expect(res).toEqual({
        countryCode: null,
        itemCommissionPercent: 12,
        restaurantCommissionPercent: 5,
        plans: [{ id: 'STANDARD', commissionPercent: 12 }],
        launchPromo: null,
      });
    });

    it('maps Cameroon country name onto Africa rates', async () => {
      const service = makeService();
      const res = await service.getBusinessPricing('Cameroon');
      expect(res.countryCode).toBe('CM');
      expect(res.itemCommissionPercent).toBe(7);
      expect(res.restaurantCommissionPercent).toBe(5);
      expect(res.launchPromo).toBeNull();
    });
  });
});

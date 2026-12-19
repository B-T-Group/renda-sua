import { LaunchPromoService } from './launch-promo.service';

describe('LaunchPromoService (retired)', () => {
  const makeService = (rows: any[] = []) => {
    const query = jest.fn().mockResolvedValue(rows);
    return {
      service: new LaunchPromoService({ query } as any),
      query,
    };
  };

  it('returns null / false for all active promo operations', async () => {
    const { service, query } = makeService([{ id: 'slot-1' }]);
    expect(await service.claimSlotIfAvailable('biz-1', 'CM')).toBeNull();
    expect(await service.promoAvailableForBusiness('biz-1')).toBe(false);
    expect(await service.consumePromoOrder('biz-1', 'ord-1')).toBe(false);
    expect(await service.getPublicSummaryForCountry('CM')).toBeNull();
    expect(await service.getSlotForBusiness('biz-1')).toBeNull();
    expect(await service.releaseExpiredSlots()).toEqual({ released: 0 });
    expect(query).not.toHaveBeenCalled();
  });

  it('retains read-only historical lookup for orderConsumedPromo', async () => {
    const { service, query } = makeService([{ order_id: 'ord-old' }]);
    expect(await service.orderConsumedPromo('ord-old')).toBe(true);
    expect(query).toHaveBeenCalledTimes(1);
  });
});

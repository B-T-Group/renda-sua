jest.mock('../notifications/notifications.service', () => ({
  NotificationsService: class NotificationsService {},
}));
jest.mock('../addresses/addresses.service', () => ({
  AddressesService: class AddressesService {},
}));
jest.mock('../merchant-lifecycle/merchant-lifecycle.service', () => ({
  MerchantLifecycleService: class MerchantLifecycleService {},
}));

import { InventoryItemsService, type InventoryItem } from './inventory-items.service';

describe('legacy relevance promotion boost', () => {
  const now = Date.parse('2026-12-29T12:00:00.000Z');
  const empty = new Set<never>();
  const service = new InventoryItemsService(
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any
  );
  const score = (promotion: InventoryItem['promotion']) =>
    (service as any).computeRelevanceScore(
      {
        id: 'inv-1',
        item_id: 'item-1',
        viewsCount: 0,
        created_at: '2026-12-01T00:00:00.000Z',
        promotion,
      } as InventoryItem,
      empty,
      empty,
      empty,
      empty,
      now
    ) as number;

  it('boosts a live promotion, more when sponsored', () => {
    expect(score(null)).toBe(1);
    expect(score({ promoted: true })).toBe(1 + 800);
    expect(score({ promoted: true, sponsored: true })).toBe(1 + 1000);
    expect(
      score({ promoted: true, start: '2026-12-01T00:00:00.000Z', end: '2027-01-01T00:00:00.000Z' })
    ).toBe(1 + 800);
  });

  it('does not boost an expired, future, or promoted:false promotion', () => {
    expect(score({ promoted: true, end: '2026-12-20T00:00:00.000Z' })).toBe(1);
    expect(score({ promoted: true, sponsored: true, end: '2026-12-20T00:00:00.000Z' })).toBe(1);
    expect(score({ promoted: true, start: '2027-01-01T00:00:00.000Z' })).toBe(1);
    expect(score({ promoted: false, sponsored: true })).toBe(1);
  });
});

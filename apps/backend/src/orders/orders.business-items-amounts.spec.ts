jest.mock('../notifications/notifications.service', () => ({
  NotificationsService: class NotificationsService {},
}));

import { OrdersService } from './orders.service';

// OrdersService.withBusinessItemsAmounts wires the util to Hasura and the commission config.
describe('OrdersService.withBusinessItemsAmounts', () => {
  const run = (self: unknown, orders: unknown[]) =>
    (OrdersService.prototype as any).withBusinessItemsAmounts.call(
      {
        logger: { error: jest.fn() },
        attachBusinessItemsAmounts: (OrdersService.prototype as any).attachBusinessItemsAmounts,
        ...(self as object),
      },
      orders
    );

  it('reads the business order_subtotal payouts in one query and uses them', async () => {
    const executeQuery = jest.fn().mockResolvedValue({
      commission_payouts: [{ order_id: 'o1', amount: '34.50' }],
    });
    const getCommissionConfigs = jest.fn();
    const self = {
      logger: { error: jest.fn() },
      attachBusinessItemsAmounts: (OrdersService.prototype as any).attachBusinessItemsAmounts,
      hasuraSystemService: { executeQuery },
      commissionsService: { getCommissionConfigs },
    };
    const out = await run(self, [
      { id: 'o1', pricing_version: 1, subtotal: '39.20', currency: 'CAD' },
      { id: 'o2', pricing_version: 2, subtotal: 44, currency: 'CAD' },
    ]);
    expect(out[0].business_items_amount).toBe(34.5);
    expect(out[1].business_items_amount).toBeUndefined();
    expect(executeQuery).toHaveBeenCalledTimes(1);
    expect(String(executeQuery.mock.calls[0][0])).toContain('commission_payouts');
    expect(executeQuery.mock.calls[0][1]).toEqual({
      ids: ['o1'],
      recipient: 'business',
      type: 'order_subtotal',
    });
    expect(getCommissionConfigs).not.toHaveBeenCalled();
  });

  it('returns the list unchanged when the payout lookup fails', async () => {
    const self: any = {
      logger: { error: jest.fn() },
      hasuraSystemService: { executeQuery: jest.fn().mockRejectedValue(new Error('hasura down')) },
      commissionsService: { getCommissionConfigs: jest.fn() },
    };
    self.attachBusinessItemsAmounts = (OrdersService.prototype as any).attachBusinessItemsAmounts;
    const orders = [{ id: 'o1', pricing_version: 1, subtotal: 10, currency: 'CAD' }];
    await expect(run(self, orders)).resolves.toBe(orders);
    expect(self.logger.error).toHaveBeenCalled();
  });

  it('falls back to the location commission rate before payout', async () => {
    const self = {
      logger: { error: jest.fn() },
      hasuraSystemService: { executeQuery: jest.fn().mockResolvedValue({ commission_payouts: [] }) },
      commissionsService: {
        getCommissionConfigs: jest.fn().mockResolvedValue({ rendasuaItemCommissionPercentage: 12 }),
      },
    };
    const out = await run(self, [
      { id: 'o1', pricing_version: 1, subtotal: 34, currency: 'CAD', business_location_id: 'l1' },
    ]);
    expect(out[0].business_items_amount).toBe(29.92);
    expect(self.commissionsService.getCommissionConfigs).toHaveBeenCalledWith('l1');
  });
});

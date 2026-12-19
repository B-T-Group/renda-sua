jest.mock('../notifications/notifications.service', () => ({
  NotificationsService: class NotificationsService {},
}));

import { OrdersService } from './orders.service';

/**
 * Non-Stripe merchants can accept orders before confirming their Mobile Money
 * payout phone. Earnings stay held in the location wallet until confirmed.
 */
describe('confirmOrder does not gate on Mobile Money phone confirmation', () => {
  it('does not define assertMerchantConfirmPhoneReady on OrdersService', () => {
    expect(
      (OrdersService.prototype as Record<string, unknown>)
        .assertMerchantConfirmPhoneReady
    ).toBeUndefined();
  });
});

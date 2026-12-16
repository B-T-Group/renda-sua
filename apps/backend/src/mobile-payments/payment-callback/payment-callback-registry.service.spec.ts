jest.mock('../../notifications/notifications.service', () => ({
  NotificationsService: jest.fn(),
}));
import { PaymentCallbackRegistryService } from './payment-callback-registry.service';

jest.mock('../../orders/order-payment-callback.handler', () => ({
  OrderPaymentCallbackHandler: class OrderPaymentCallbackHandler {},
}));
jest.mock('../../rentals/rental-payment-callback.handler', () => ({
  RentalPaymentCallbackHandler: class RentalPaymentCallbackHandler {},
}));
jest.mock('../../business-tokens/token-payment-callback.handler', () => ({
  TokenPaymentCallbackHandler: class TokenPaymentCallbackHandler {},
}));
jest.mock('../../reel-ai-tokens/reel-ai-token-payment-callback.handler', () => ({
  ReelAiTokenPaymentCallbackHandler: class ReelAiTokenPaymentCallbackHandler {},
}));
jest.mock('../../business-boosts/business-boost-payment-callback.handler', () => ({
  BusinessBoostPaymentCallbackHandler: class BusinessBoostPaymentCallbackHandler {},
}));
jest.mock('../../mobile-payment-phones/phone-verification-callback.handler', () => ({
  PhoneVerificationCallbackHandler: class PhoneVerificationCallbackHandler {},
}));

describe('PaymentCallbackRegistryService', () => {
  it('resolves registered payment callback handlers and skips missing ones', () => {
    const orderHandler = { name: 'order' };
    const tokenHandler = { name: 'token' };
    const moduleRef = {
      get: jest.fn((type: { name: string }) => {
        if (type.name === 'OrderPaymentCallbackHandler') return orderHandler;
        if (type.name === 'TokenPaymentCallbackHandler') return tokenHandler;
        return undefined;
      }),
    };

    const service = new PaymentCallbackRegistryService(moduleRef as never);
    const handlers = service.getHandlers();

    expect(handlers).toEqual([orderHandler, tokenHandler]);
    expect(moduleRef.get).toHaveBeenCalledTimes(6);
    expect(moduleRef.get).toHaveBeenCalledWith(expect.any(Function), {
      strict: false,
    });
  });
});

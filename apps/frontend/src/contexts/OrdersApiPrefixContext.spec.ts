import { withOrdersApiPrefix } from './OrdersApiPrefixContext';

describe('withOrdersApiPrefix', () => {
  it('leaves owner paths unchanged', () => {
    expect(withOrdersApiPrefix('', '/orders/1/pickup-noshow')).toBe(
      '/orders/1/pickup-noshow'
    );
  });

  it('rewrites delegate order and issue paths', () => {
    expect(withOrdersApiPrefix('/delegate', '/orders/1/fail-pickup')).toBe(
      '/delegate/orders/1/fail-pickup'
    );
    expect(withOrdersApiPrefix('/delegate', '/failed-deliveries/1')).toBe(
      '/delegate/failed-deliveries/1'
    );
    expect(withOrdersApiPrefix('/delegate', '/failed-pickups')).toBe(
      '/delegate/failed-pickups'
    );
  });

  it('keeps shared reason catalogs on the owner path', () => {
    expect(
      withOrdersApiPrefix('/delegate', '/failed-pickups/reasons?language=en')
    ).toBe('/failed-pickups/reasons?language=en');
  });
});

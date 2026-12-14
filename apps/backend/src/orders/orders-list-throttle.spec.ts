import { OrdersController } from './orders.controller';

/**
 * The business Orders screens refresh GET /orders (and the summary) on every
 * live order event, so those two handlers get 60/min while the rest of the
 * controller keeps the class default of 30/min.
 */
describe('OrdersController throttle limits', () => {
  const limitOf = (target: object) =>
    Reflect.getMetadata('THROTTLER:LIMITshort', target);

  it('keeps 30/min as the controller default', () => {
    expect(limitOf(OrdersController)).toBe(30);
  });

  it('gives the list and the summary 60/min', () => {
    expect(limitOf(OrdersController.prototype.getOrders)).toBe(60);
    expect(limitOf(OrdersController.prototype.getOrdersSummary)).toBe(60);
  });

  it('leaves other handlers on the class default (no handler override)', () => {
    expect(limitOf(OrdersController.prototype.getOpenOrders)).toBeUndefined();
    expect(limitOf(OrdersController.prototype.getOrderById)).toBeUndefined();
  });
});

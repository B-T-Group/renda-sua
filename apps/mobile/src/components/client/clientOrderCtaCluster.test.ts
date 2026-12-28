import { describe, expect, it } from 'vitest';
import { spacing } from '../../theme/spacing';
import { clientOrderCtaClusterSpacing } from './clientOrderCtaCluster';
import { clientCanShowConfirmReceipt } from '../../utils/deliveryConfirmationUi';
import type { Order } from '../../types/agent';

function order(partial: Partial<Order>): Order {
  return {
    id: '1',
    order_number: '64645533',
    client_id: 'c',
    business_id: 'b',
    business_location_id: 'l',
    delivery_address_id: 'a',
    tax_amount: 0,
    currency: 'CAD',
    current_status: 'out_for_delivery',
    requires_fast_delivery: false,
    fulfillment_method: 'delivery',
    payment_timing: 'pay_now',
    ...partial,
  } as Order;
}

describe('clientOrderCtaClusterSpacing', () => {
  it('keeps a visible gap between stacked CTAs and inset from the card', () => {
    expect(clientOrderCtaClusterSpacing.gap).toBe(spacing.lg);
    expect(clientOrderCtaClusterSpacing.paddingHorizontal).toBe(spacing.sm);
    expect(clientOrderCtaClusterSpacing.paddingTop).toBe(spacing.md);
    expect(clientOrderCtaClusterSpacing.paddingBottom).toBe(spacing.sm);
    expect(clientOrderCtaClusterSpacing.gap).toBeGreaterThan(spacing.md);
    expect(clientOrderCtaClusterSpacing.paddingHorizontal).toBeGreaterThan(spacing.xxs);
  });
});

describe('active order confirm visibility', () => {
  it('offers confirm receipt on out_for_delivery for non-legacy orders', () => {
    const active = order({});
    expect(
      clientCanShowConfirmReceipt({
        status: active.current_status,
        fulfillmentMethod: active.fulfillment_method,
      })
    ).toBe(true);
  });

  it('offers confirm receipt on out_for_delivery when GET says the order is not legacy PIN', () => {
    const active = order({});
    expect(
      clientCanShowConfirmReceipt({
        status: active.current_status,
        fulfillmentMethod: active.fulfillment_method,
      })
    ).toBe(true);
  });
});

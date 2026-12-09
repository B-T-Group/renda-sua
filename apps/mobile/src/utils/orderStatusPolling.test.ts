import { describe, expect, it } from 'vitest';
import { shouldPollOrderStatus } from './orderStatusPolling';

describe('shouldPollOrderStatus', () => {
  it('polls while the order can still change', () => {
    for (const status of [
      'pending_payment',
      'pending',
      'confirmed',
      'preparing',
      'ready_for_pickup',
      'assigned_to_agent',
      'out_for_delivery',
      'awaiting_client_confirmation',
    ]) {
      expect(shouldPollOrderStatus(status)).toBe(true);
    }
  });

  it('stops at terminal statuses and when there is no order yet', () => {
    for (const status of ['complete', 'delivered', 'cancelled', 'failed', 'refunded']) {
      expect(shouldPollOrderStatus(status)).toBe(false);
    }
    expect(shouldPollOrderStatus(undefined)).toBe(false);
  });
});

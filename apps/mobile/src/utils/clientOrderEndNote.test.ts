import { describe, expect, it } from 'vitest';
import type { Order } from '../types/agent';
import { clientOrderEndNote } from './clientOrderEndNote';

const base = {
  id: 'o1',
  order_number: '1',
  currency: 'XAF',
  total_amount: 3000,
  payment_status: 'paid',
} as Partial<Order>;

const cancelled = (
  changed_by_type: string | null,
  previous_status: string,
  extra: Partial<Order> = {}
) =>
  ({
    ...base,
    current_status: 'cancelled',
    order_status_history: [
      { id: 'h0', status: 'pending', created_at: '2026-12-01T10:00:00Z' },
      {
        id: 'h1',
        status: 'cancelled',
        previous_status,
        changed_by_type,
        created_at: '2026-12-01T10:05:00Z',
      },
    ],
    ...extra,
  } as Order);

describe('clientOrderEndNote', () => {
  it('says nothing for active and completed orders', () => {
    expect(
      clientOrderEndNote({ ...base, current_status: 'preparing' } as Order)
    ).toBeNull();
    expect(
      clientOrderEndNote({ ...base, current_status: 'complete' } as Order)
    ).toBeNull();
  });

  it('explains who ended a cancelled order and why, from the status history', () => {
    expect(clientOrderEndNote(cancelled('client', 'pending'))?.reason?.key).toBe(
      'orders.client.end.cancelledByYou'
    );
    expect(clientOrderEndNote(cancelled('business', 'pending'))?.reason?.key).toBe(
      'orders.client.end.storeDeclined'
    );
    expect(clientOrderEndNote(cancelled('business', 'preparing'))?.reason?.key).toBe(
      'orders.client.end.storeCancelled'
    );
    expect(clientOrderEndNote(cancelled('system', 'pending'))?.reason?.key).toBe(
      'orders.client.end.notAccepted'
    );
    expect(
      clientOrderEndNote(cancelled('system', 'pending_payment'))?.reason?.key
    ).toBe('orders.client.end.paymentIncomplete');
  });

  it('gives no reason when the history cannot prove one', () => {
    expect(clientOrderEndNote(cancelled('agent', 'pending'))).toBeNull();
    expect(
      clientOrderEndNote({ ...base, current_status: 'cancelled' } as Order)
    ).toBeNull();
  });

  it('never shows refund wording for a paid order that was only cancelled', () => {
    const note = clientOrderEndNote(cancelled('business', 'pending'));
    expect(note?.refund).toBeNull();
  });

  it('shows a refund line only when a refund happened or is pending', () => {
    const refunded = clientOrderEndNote(
      cancelled('business', 'pending', { payment_status: 'refunded' })
    );
    expect(refunded?.refund).toEqual({
      key: 'orders.client.end.refunded',
      defaultValue: 'Refunded: {{amount}}.',
      money: { amount: 3000, currency: 'XAF' },
    });
    const pending = clientOrderEndNote(
      cancelled('business', 'pending', {
        deposit_amount: 500,
        deposit_refund_status: 'pending',
      })
    );
    expect(pending?.refund?.key).toBe('orders.client.end.refundPending');
    expect(pending?.refund?.money?.amount).toBe(500);
    const depositRefunded = clientOrderEndNote(
      cancelled('client', 'confirmed', {
        deposit_amount: 500,
        deposit_refund_status: 'refunded',
      })
    );
    expect(depositRefunded?.refund?.money?.amount).toBe(500);
  });

  it('does not claim a refund when the refund failed or never started', () => {
    expect(
      clientOrderEndNote(
        cancelled('business', 'pending', {
          deposit_amount: 500,
          deposit_refund_status: 'failed',
        })
      )?.refund
    ).toBeNull();
    expect(
      clientOrderEndNote(
        cancelled('business', 'pending', {
          deposit_amount: 500,
          deposit_refund_status: 'none',
        })
      )?.refund
    ).toBeNull();
  });

  it('covers failed and refunded statuses', () => {
    expect(
      clientOrderEndNote({ ...base, current_status: 'failed' } as Order)?.reason?.key
    ).toBe('orders.client.end.failed');
    const refunded = clientOrderEndNote({
      ...base,
      current_status: 'refunded',
    } as Order);
    expect(refunded?.reason).toBeNull();
    expect(refunded?.refund?.key).toBe('orders.client.end.refunded');
  });
});

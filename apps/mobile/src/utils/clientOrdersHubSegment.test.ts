import { describe, expect, it } from 'vitest';
import type { Order } from '../types/agent';
import { pickInitialClientOrdersSegment } from './clientOrdersHubSegment';

const order = (id: string, status: string, extra: Partial<Order> = {}) =>
  ({
    id,
    order_number: id,
    current_status: status,
    payment_status: 'paid',
    ...extra,
  } as Order);

describe('pickInitialClientOrdersSegment', () => {
  it('opens on All when there are no orders', () => {
    expect(pickInitialClientOrdersSegment([])).toBe('all');
  });

  it('opens on Waiting right after placing an order the store has not accepted', () => {
    expect(pickInitialClientOrdersSegment([order('a', 'pending')])).toBe(
      'waiting'
    );
  });

  it('opens on Action when the buyer has something to do', () => {
    expect(
      pickInitialClientOrdersSegment([
        order('a', 'pending'),
        order('b', 'awaiting_client_confirmation'),
      ])
    ).toBe('action_needed');
  });

  it('opens on All when every order is finished', () => {
    expect(
      pickInitialClientOrdersSegment([
        order('a', 'complete'),
        order('b', 'cancelled'),
      ])
    ).toBe('all');
  });
});

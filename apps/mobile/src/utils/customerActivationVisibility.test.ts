import { describe, expect, it } from 'vitest';
import {
  customerActivationVisibility,
  hasClientPlacedOrder,
  type CustomerActivationOrdersState,
} from './customerActivationVisibility';

const settled: CustomerActivationOrdersState = {
  ordersProvided: false,
  ordersLoading: false,
  ordersError: null,
};

describe('customerActivationVisibility', () => {
  it('hides the checklist while client orders are still loading', () => {
    expect(
      customerActivationVisibility({
        ...settled,
        ordersLoading: true,
        allStepsComplete: false,
      })
    ).toBe('loading');
  });

  it('hides the checklist when the orders request failed (does not flash as incomplete)', () => {
    expect(
      customerActivationVisibility({
        ...settled,
        ordersError: 'network',
        allStepsComplete: false,
      })
    ).toBe('error');
  });

  it('hides the checklist when a fully loaded account has finished every step', () => {
    expect(customerActivationVisibility({ ...settled, allStepsComplete: true })).toBe(
      'hidden'
    );
  });

  it('shows the checklist when a fully loaded account is still incomplete', () => {
    expect(
      customerActivationVisibility({ ...settled, allStepsComplete: false })
    ).toBe('visible');
  });

  it('does not wait for the orders request when hasPlacedOrder was provided', () => {
    expect(
      customerActivationVisibility({
        ordersProvided: true,
        ordersLoading: true,
        ordersError: 'ignored',
        allStepsComplete: false,
      })
    ).toBe('visible');
    expect(
      customerActivationVisibility({
        ordersProvided: true,
        ordersLoading: true,
        ordersError: 'ignored',
        allStepsComplete: true,
      })
    ).toBe('hidden');
  });
});

describe('hasClientPlacedOrder', () => {
  it('is false for an empty list or only cancelled orders', () => {
    expect(hasClientPlacedOrder([])).toBe(false);
    expect(hasClientPlacedOrder([{ current_status: 'cancelled' }])).toBe(false);
  });

  it('is true when any non-cancelled order exists', () => {
    expect(
      hasClientPlacedOrder([
        { current_status: 'cancelled' },
        { current_status: 'delivered' },
      ])
    ).toBe(true);
  });
});

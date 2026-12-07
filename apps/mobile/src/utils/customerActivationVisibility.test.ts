import { describe, expect, it } from 'vitest';
import {
  clientReviewQueryNeeded,
  customerActivationVisibility,
  hasClientLeftReview,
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

  it('does not wait for the review probe when the client has not placed an order', () => {
    expect(
      customerActivationVisibility({
        ...settled,
        hasPlacedOrder: false,
        reviewLoading: true,
        reviewError: 'ignored',
        allStepsComplete: false,
      })
    ).toBe('visible');
  });

  it('hides the checklist while the review probe is still loading after an order', () => {
    expect(
      customerActivationVisibility({
        ...settled,
        hasPlacedOrder: true,
        reviewLoading: true,
        allStepsComplete: false,
      })
    ).toBe('loading');
  });

  it('hides the checklist when the review probe failed (does not flash as unreviewed)', () => {
    expect(
      customerActivationVisibility({
        ...settled,
        hasPlacedOrder: true,
        reviewError: 'network',
        allStepsComplete: false,
      })
    ).toBe('error');
  });

  it('shows the checklist when a fully loaded client has ordered but not reviewed', () => {
    expect(
      customerActivationVisibility({
        ...settled,
        hasPlacedOrder: true,
        reviewLoading: false,
        reviewError: null,
        allStepsComplete: false,
      })
    ).toBe('visible');
  });

  it('hides the checklist when a fully loaded client has ordered and already reviewed', () => {
    expect(
      customerActivationVisibility({
        ...settled,
        hasPlacedOrder: true,
        reviewLoading: false,
        reviewError: null,
        allStepsComplete: true,
      })
    ).toBe('hidden');
  });

  it('does not wait for the review probe when hasLeftReview was provided', () => {
    expect(
      customerActivationVisibility({
        ...settled,
        hasPlacedOrder: true,
        reviewProvided: true,
        reviewLoading: true,
        reviewError: 'ignored',
        allStepsComplete: false,
      })
    ).toBe('visible');
    expect(
      customerActivationVisibility({
        ...settled,
        hasPlacedOrder: true,
        reviewProvided: true,
        reviewLoading: true,
        allStepsComplete: true,
      })
    ).toBe('hidden');
  });
});

describe('clientReviewQueryNeeded', () => {
  it('is false until orders have settled and the client has placed an order', () => {
    expect(clientReviewQueryNeeded({ ...settled, hasPlacedOrder: false })).toBe(
      false
    );
    expect(
      clientReviewQueryNeeded({
        ...settled,
        ordersLoading: true,
        hasPlacedOrder: true,
      })
    ).toBe(false);
    expect(
      clientReviewQueryNeeded({
        ...settled,
        ordersError: 'network',
        hasPlacedOrder: true,
      })
    ).toBe(false);
    expect(clientReviewQueryNeeded({ ...settled, hasPlacedOrder: true })).toBe(
      true
    );
  });

  it('is false when hasLeftReview was already provided', () => {
    expect(
      clientReviewQueryNeeded({
        ...settled,
        hasPlacedOrder: true,
        reviewProvided: true,
      })
    ).toBe(false);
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

describe('hasClientLeftReview', () => {
  it('is false for an empty list', () => {
    expect(hasClientLeftReview([])).toBe(false);
  });

  it('is true when any rating row is present', () => {
    expect(hasClientLeftReview([{ id: 'r1' }])).toBe(true);
  });
});

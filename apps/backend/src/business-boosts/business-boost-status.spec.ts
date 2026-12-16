import {
  assertBoostTransition,
  BUSINESS_BOOST_STATUSES,
  BUSINESS_BOOST_TRANSITIONS,
  boostStatusesThatCanReach,
  canTransitionBoost,
  InvalidBoostTransitionError,
} from './business-boost-status';

describe('business boost status machine', () => {
  it('follows the happy path draft → completed', () => {
    const path = ['draft', 'pending_payment', 'paid', 'in_review', 'submitted', 'in_meta_review', 'active', 'completed'] as const;
    for (let i = 0; i < path.length - 1; i++) {
      expect(canTransitionBoost(path[i], path[i + 1])).toBe(true);
    }
  });

  it('never lets a paid boost skip the ops review on its way to Meta', () => {
    expect(canTransitionBoost('paid', 'submitted')).toBe(false);
    expect(canTransitionBoost('paid', 'active')).toBe(false);
    expect(canTransitionBoost('pending_payment', 'in_review')).toBe(false);
    expect(boostStatusesThatCanReach('submitted')).toEqual(['in_review']);
  });

  it('treats refunded and cancelled as terminal', () => {
    expect(BUSINESS_BOOST_TRANSITIONS.refunded).toEqual([]);
    expect(BUSINESS_BOOST_TRANSITIONS.cancelled).toEqual([]);
  });

  it('only references known statuses', () => {
    for (const to of Object.values(BUSINESS_BOOST_TRANSITIONS).flat()) {
      expect(BUSINESS_BOOST_STATUSES).toContain(to);
    }
  });

  it('allows rejection to be fixed (back to ops) or refunded, and unspent budget to extend or refund', () => {
    expect(canTransitionBoost('rejected', 'in_review')).toBe(true);
    expect(canTransitionBoost('rejected', 'refunded')).toBe(true);
    expect(canTransitionBoost('completed', 'active')).toBe(true);
    expect(canTransitionBoost('completed', 'refunded')).toBe(true);
  });

  it('throws on an invalid transition', () => {
    expect(() => assertBoostTransition('draft', 'active')).toThrow(InvalidBoostTransitionError);
  });
});

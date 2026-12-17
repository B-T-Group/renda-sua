import { boostErrorStatus } from '../hooks/useBusinessBoosts';
import { boostCanCancel, boostCancelNeedsMomoNote, boostCanRetryPayment } from './businessBoosts';

describe('boostErrorStatus (web)', () => {
  it('reads the axios error status', () => {
    expect(boostErrorStatus({ response: { status: 409 } })).toBe(409);
    expect(boostErrorStatus(new Error('x'))).toBeUndefined();
  });
});

describe('boost cancel helpers', () => {
  it('allows cancel only for draft and pending_payment', () => {
    expect(boostCanCancel('draft')).toBe(true);
    expect(boostCanCancel('pending_payment')).toBe(true);
    for (const s of ['paid', 'in_review', 'submitted', 'active', 'completed', 'rejected', 'refunded', 'cancelled', null]) {
      expect(boostCanCancel(s)).toBe(false);
    }
  });

  it('adds the Mobile Money note only for a pending Mobile Money payment', () => {
    expect(boostCancelNeedsMomoNote({ status: 'pending_payment', payment_rail: 'mobile_money' })).toBe(true);
    expect(boostCancelNeedsMomoNote({ status: 'pending_payment', payment_rail: 'stripe' })).toBe(false);
    expect(boostCancelNeedsMomoNote({ status: 'draft', payment_rail: 'mobile_money' })).toBe(false);
  });
});

describe('boostCanRetryPayment for card boosts', () => {
  const now = Date.parse('2026-12-17T12:00:00Z');
  it('lets a Stripe pending payment be retried right away', () => {
    expect(boostCanRetryPayment({ status: 'pending_payment', updated_at: '2026-12-17T11:59:00Z', payment_rail: 'stripe' }, now)).toBe(true);
  });
  it('keeps the 30-minute wait for Mobile Money', () => {
    expect(boostCanRetryPayment({ status: 'pending_payment', updated_at: '2026-12-17T11:59:00Z', payment_rail: 'mobile_money' }, now)).toBe(false);
  });
});

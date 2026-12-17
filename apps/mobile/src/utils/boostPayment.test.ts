import { describe, expect, it, vi } from 'vitest';
import { boostErrorStatus, pollBoostAfterCardPayment } from './boostPayment';
import { boostCanCancel, boostCancelNeedsMomoNote, boostCanRetryPayment } from './businessBoosts';

describe('pollBoostAfterCardPayment', () => {
  const noSleep = async () => undefined;

  it('polls GET boost until the status leaves pending_payment', async () => {
    const statuses = ['pending_payment', 'pending_payment', 'in_review'];
    const getBoost = vi.fn(async (id: string) => ({ id, status: statuses.shift() ?? 'in_review' }));
    const res = await pollBoostAfterCardPayment('b1', getBoost, { sleep: noSleep });
    expect(res?.status).toBe('in_review');
    expect(getBoost).toHaveBeenCalledTimes(3);
    expect(getBoost).toHaveBeenCalledWith('b1');
  });

  it('returns the last boost when it stays pending_payment', async () => {
    const getBoost = vi.fn(async (id: string) => ({ id, status: 'pending_payment' }));
    const res = await pollBoostAfterCardPayment('b1', getBoost, { attempts: 4, sleep: noSleep });
    expect(res?.status).toBe('pending_payment');
    expect(getBoost).toHaveBeenCalledTimes(4);
  });

  it('keeps polling through transient errors and never throws', async () => {
    const getBoost = vi
      .fn<(id: string) => Promise<{ id: string; status: string }>>()
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce({ id: 'b1', status: 'paid' });
    const res = await pollBoostAfterCardPayment('b1', getBoost, { sleep: noSleep });
    expect(res?.status).toBe('paid');
  });

  it('returns null when every poll fails', async () => {
    const getBoost = vi.fn(async () => {
      throw new Error('offline');
    });
    expect(await pollBoostAfterCardPayment('b1', getBoost, { attempts: 2, sleep: noSleep })).toBeNull();
  });
});

describe('boostErrorStatus', () => {
  it('reads the apiClient error status', () => {
    expect(boostErrorStatus(Object.assign(new Error('x'), { status: 409 }))).toBe(409);
    expect(boostErrorStatus(new Error('x'))).toBeUndefined();
    expect(boostErrorStatus(null)).toBeUndefined();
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

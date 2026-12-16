import { describe, expect, it } from 'vitest';
import {
  boostCanRetryPayment,
  boostAutoRefundDate,
  boostCreativeFor,
  boostFeePercent,
  boostHasStats,
  boostOffersUnspentChoice,
  boostRunDay,
  boostSelectedFormat,
  boostSelectionChanges,
  boostSpentAmount,
  boostSpentPercent,
  boostStage,
  boostTimelineState,
  boostUnspentAmount,
  formatBoostMoney,
  isBoostEditable,
} from './businessBoosts';

describe('boostStage', () => {
  it('groups backend statuses into what the business sees', () => {
    expect(boostStage('draft')).toBe('draft');
    expect(boostStage('pending_payment')).toBe('awaiting_payment');
    expect(boostStage('paid')).toBe('rendasua_review');
    expect(boostStage('in_review')).toBe('rendasua_review');
    expect(boostStage('submitted')).toBe('meta_review');
    expect(boostStage('in_meta_review')).toBe('meta_review');
    expect(boostStage('active')).toBe('live');
    expect(boostStage('completed')).toBe('completed');
    expect(boostStage('rejected')).toBe('rejected');
    expect(boostStage('refunded')).toBe('refunded');
    expect(boostStage('cancelled')).toBe('cancelled');
    expect(boostStage(undefined)).toBe('draft');
  });

  it('marks timeline steps', () => {
    expect(boostTimelineState('meta_review', 'rendasua_review')).toBe('done');
    expect(boostTimelineState('meta_review', 'meta_review')).toBe('now');
    expect(boostTimelineState('meta_review', 'live')).toBe('todo');
    expect(boostTimelineState('completed', 'completed')).toBe('done');
  });

  it('knows which stages have stats and which can be edited', () => {
    expect(boostHasStats('live')).toBe(true);
    expect(boostHasStats('meta_review')).toBe(false);
    expect(boostHasStats('refunded', null)).toBe(false);
    expect(boostHasStats('refunded', '2026-12-01T00:00:00Z')).toBe(true);
    expect(isBoostEditable('rejected')).toBe(true);
    expect(isBoostEditable('active')).toBe(false);
  });
});

describe('formatBoostMoney', () => {
  it('puts the currency after the amount', () => {
    expect(formatBoostMoney(12000, 'XAF', 'en')).toBe('12,000\u00A0XAF');
    expect(formatBoostMoney(12000, 'XAF', 'fr')).toBe('12\u202F000\u00A0XAF');
    expect(formatBoostMoney(23, 'CAD', 'en')).toBe('23\u00A0CAD');
    expect(formatBoostMoney(27.6, 'CAD', 'fr')).toBe('27,60\u00A0CAD');
    expect(formatBoostMoney('27.6', 'CAD', 'en')).toBe('27.60\u00A0CAD');
  });
});

describe('money helpers', () => {
  it('derives the fee percent from the quote', () => {
    expect(boostFeePercent(10000, 2000)).toBe(20);
    expect(boostFeePercent(23, 4.6)).toBe(20);
    expect(boostFeePercent(0, 1)).toBe(0);
  });

  it('computes spend share and amounts', () => {
    expect(boostSpentPercent(11.5, 23)).toBe(50);
    expect(boostSpentPercent(30, 23)).toBe(100);
    expect(boostSpentPercent(0, 23)).toBe(0);
    expect(boostSpentAmount(25000, 'XAF', 52)).toBe(13000);
    expect(boostSpentAmount(57, 'CAD', 50)).toBe(28.5);
  });

  it('mirrors the backend unspent refund (floored)', () => {
    expect(boostUnspentAmount({ adBudget: 25000, currency: 'XAF', metaBudgetCad: 57, metaSpentCad: 50 })).toBe(3070);
    expect(boostUnspentAmount({ adBudget: 57, currency: 'CAD', metaBudgetCad: 57, metaSpentCad: 50 })).toBe(7);
  });

  it('offers the unspent choice only on finished boosts with enough left', () => {
    const base = { status: 'completed', ad_budget_amount: 25000, currency: 'XAF', meta_spend_cad: 57, meta_spend_to_date_cad: 50 };
    expect(boostOffersUnspentChoice(base)).toBe(true);
    expect(boostOffersUnspentChoice({ ...base, unspent_choice: 'wallet' })).toBe(false);
    expect(boostOffersUnspentChoice({ ...base, status: 'active' })).toBe(false);
    expect(boostOffersUnspentChoice({ ...base, meta_spend_to_date_cad: 56.5 })).toBe(false);
  });
});

describe('dates', () => {
  it('auto refund is 7 days after the rejection', () => {
    expect(boostAutoRefundDate('2026-12-16T10:00:00Z')?.toISOString()).toBe('2026-12-23T10:00:00.000Z');
    expect(boostAutoRefundDate(null)).toBeNull();
  });

  it('counts the run day, capped to the duration', () => {
    const now = new Date('2026-12-19T12:00:00Z');
    expect(boostRunDay({ startsAt: '2026-12-16T10:00:00Z', durationDays: 7, now })).toEqual({ day: 4, total: 7 });
    expect(boostRunDay({ startsAt: '2026-11-01T10:00:00Z', durationDays: 7, now })).toEqual({ day: 7, total: 7 });
    expect(boostRunDay({ durationDays: 7, now })).toBeNull();
  });
});

describe('creatives', () => {
  const creatives = [
    { id: 'fi', language: 'fr', format: 'image', is_selected: false },
    { id: 'fc', language: 'fr', format: 'carousel', is_selected: true },
    { id: 'ei', language: 'en', format: 'image', is_selected: false },
    { id: 'ec', language: 'en', format: 'carousel', is_selected: true },
  ];

  it('finds the creative for a language and format', () => {
    expect(boostCreativeFor(creatives, 'fr')?.id).toBe('fc');
    expect(boostCreativeFor(creatives, 'en', 'image')?.id).toBe('ei');
    expect(boostSelectedFormat(creatives)).toBe('carousel');
  });

  it('lists only the selection changes needed', () => {
    expect(boostSelectionChanges(creatives, 'carousel')).toEqual([]);
    expect(boostSelectionChanges(creatives, 'image')).toEqual([
      ['fi', true],
      ['fc', false],
      ['ei', true],
      ['ec', false],
    ]);
    expect(boostSelectionChanges(creatives.filter((c) => c.format === 'image'), 'carousel')).toEqual([]);
  });
});

describe('boostCanRetryPayment', () => {
  const now = Date.parse('2026-12-16T12:00:00Z');
  it('only after 30 minutes in pending_payment', () => {
    expect(boostCanRetryPayment({ status: 'pending_payment', updated_at: '2026-12-16T11:45:00Z' }, now)).toBe(false);
    expect(boostCanRetryPayment({ status: 'pending_payment', updated_at: '2026-12-16T11:29:00Z' }, now)).toBe(true);
    expect(boostCanRetryPayment({ status: 'draft', updated_at: '2026-12-16T10:00:00Z' }, now)).toBe(false);
  });
});

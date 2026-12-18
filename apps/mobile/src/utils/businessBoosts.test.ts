import { describe, expect, it } from 'vitest';
import {
  boostCanRetryPayment,
  boostAutoRefundDate,
  boostCanPause,
  boostCanResume,
  boostHasStats,
  isBoostBudgetExhausted,
  boostOffersUnspentChoice,
  boostRunDay,
  boostSpentAmount,
  boostSpentPercent,
  boostStage,
  boostTimelineState,
  boostUnspentAmount,
  boostIsCityTarget,
  formatBoostMoney,
  normalizeBoostCountryCode,
  normalizeCitySearch,
  uniqueSortedCityNames,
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

describe('boostCanRetryPayment', () => {
  const now = Date.parse('2026-12-16T12:00:00Z');
  it('only after 30 minutes in pending_payment', () => {
    expect(boostCanRetryPayment({ status: 'pending_payment', updated_at: '2026-12-16T11:45:00Z' }, now)).toBe(false);
    expect(boostCanRetryPayment({ status: 'pending_payment', updated_at: '2026-12-16T11:29:00Z' }, now)).toBe(true);
    expect(boostCanRetryPayment({ status: 'draft', updated_at: '2026-12-16T10:00:00Z' }, now)).toBe(false);
  });

  describe('exact rounding (no floating-point shortfall)', () => {
    it('refunds 10,000 XAF on a 50,000 XAF budget with 92 of 115 CAD spent', () => {
      expect(boostUnspentAmount({ adBudget: 50000, currency: 'XAF', metaBudgetCad: 115, metaSpentCad: 92 })).toBe(10000);
    });

    it('refunds the full ad budget when nothing was spent (fee kept)', () => {
      expect(boostUnspentAmount({ adBudget: 50000, currency: 'XAF', metaBudgetCad: 115, metaSpentCad: 0 })).toBe(50000);
      expect(boostUnspentAmount({ adBudget: 115, currency: 'CAD', metaBudgetCad: 115, metaSpentCad: 0 })).toBe(115);
    });

    it('refunds nothing when the whole budget was spent', () => {
      expect(boostUnspentAmount({ adBudget: 50000, currency: 'XAF', metaBudgetCad: 115, metaSpentCad: 115 })).toBe(0);
      expect(boostUnspentAmount({ adBudget: 115, currency: 'CAD', metaBudgetCad: 115, metaSpentCad: 115 })).toBe(0);
    });

    it('handles uneven splits and rounds down, never up', () => {
      // 25,000 * 38 / 57 = 16,666.67 -> 16,666
      expect(boostUnspentAmount({ adBudget: 25000, currency: 'XAF', metaBudgetCad: 57, metaSpentCad: 19 })).toBe(16666);
      // 10,000 * 46 / 69 = 6,666.67 -> 6,666
      expect(boostUnspentAmount({ adBudget: 10000, currency: 'XAF', metaBudgetCad: 69, metaSpentCad: 23 })).toBe(6666);
      // 25,000 * 7 / 57 = 3,070.18 -> 3,070
      expect(boostUnspentAmount({ adBudget: 25000, currency: 'XAF', metaBudgetCad: 57, metaSpentCad: 50 })).toBe(3070);
      // CAD: 115 * 23 / 115 = 23 exactly; 57 * 7 / 57 = 7 exactly
      expect(boostUnspentAmount({ adBudget: 115, currency: 'CAD', metaBudgetCad: 115, metaSpentCad: 92 })).toBe(23);
      expect(boostUnspentAmount({ adBudget: 57, currency: 'CAD', metaBudgetCad: 57, metaSpentCad: 50 })).toBe(7);
      // CAD: 23 * (23 - 7.77) / 23 = 15.23 exactly; 57 * (57 - 12.34) / 57 = 44.66 exactly
      expect(boostUnspentAmount({ adBudget: 23, currency: 'CAD', metaBudgetCad: 23, metaSpentCad: 7.77 })).toBe(15.23);
      expect(boostUnspentAmount({ adBudget: 57, currency: 'CAD', metaBudgetCad: 57, metaSpentCad: 12.34 })).toBe(44.66);
      // CAD uneven: 57 * 1 / 3 = 19 exactly; 115 * 2 / 3 = 76.666.. -> 76.66
      expect(boostUnspentAmount({ adBudget: 57, currency: 'CAD', metaBudgetCad: 57, metaSpentCad: 38 })).toBe(19);
      expect(boostUnspentAmount({ adBudget: 115, currency: 'CAD', metaBudgetCad: 115, metaSpentCad: 38.34 })).toBe(76.66);
    });

    it('never refunds more than the exact unspent share, and loses less than one unit', () => {
      const cases = [
        [50000, 115, 92],
        [25000, 57, 19],
        [10000, 23, 7],
        [10000, 23, 0.01],
        [115, 115, 33.33],
        [57, 57, 12.34],
      ] as const;
      for (const [budget, cad, spent] of cases) {
        for (const currency of ['XAF', 'CAD'] as const) {
          const adBudget = currency === 'XAF' ? budget : cad;
          const refund = boostUnspentAmount({ adBudget, currency, metaBudgetCad: cad, metaSpentCad: spent });
          const exact = (adBudget * (Math.round(cad * 100) - Math.round(spent * 100))) / Math.round(cad * 100);
          expect(refund).toBeLessThanOrEqual(exact + 1e-9);
          const unit = currency === 'XAF' ? 1 : 0.01;
          expect(exact - refund).toBeLessThan(unit + 1e-9);
        }
      }
    });
  });

  it('supports paused stage and keeps stats visible', () => {
    expect(boostStage('paused')).toBe('paused');
    expect(boostHasStats('paused')).toBe(true);
    expect(boostHasStats('live')).toBe(true);
    expect(boostHasStats('completed')).toBe(true);
  });

  it('checks budget exhaustion and pause/resume eligibility like the backend', () => {
    expect(isBoostBudgetExhausted('23', '23')).toBe(true);
    expect(isBoostBudgetExhausted('23', '22.99')).toBe(false);
    expect(isBoostBudgetExhausted('0', '5')).toBe(false);

    expect(boostCanPause({ status: 'active', meta_spend_cad: 23, meta_spend_to_date_cad: 10 })).toBe(true);
    expect(boostCanPause({ status: 'in_meta_review', meta_spend_cad: 23, meta_spend_to_date_cad: 0 })).toBe(true);
    expect(boostCanPause({ status: 'active', meta_spend_cad: 23, meta_spend_to_date_cad: 23 })).toBe(false);
    expect(boostCanPause({ status: 'paused', meta_spend_cad: 23, meta_spend_to_date_cad: 10 })).toBe(false);

    expect(boostCanResume({ status: 'paused', meta_spend_cad: 23, meta_spend_to_date_cad: 10 })).toBe(true);
    expect(boostCanResume({ status: 'paused', meta_spend_cad: 23, meta_spend_to_date_cad: 23 })).toBe(false);
    expect(boostCanResume({ status: 'active', meta_spend_cad: 23, meta_spend_to_date_cad: 10 })).toBe(false);
  });
});

describe('boost city targeting helpers', () => {
  it('normalizes country codes and city search strings', () => {
    expect(normalizeBoostCountryCode(' cm ')).toBe('CM');
    expect(normalizeBoostCountryCode('')).toBeNull();
    expect(normalizeCitySearch('  Montréal  ')).toBe('montreal');
    expect(normalizeCitySearch('Yaoundé')).toBe('yaounde');
  });

  it('deduplicates and sorts city names', () => {
    expect(
      uniqueSortedCityNames([{ name: 'Yaoundé' }, { name: 'Douala' }, { name: 'yaounde' }, { name: '  ' }])
    ).toEqual(['Douala', 'Yaoundé']);
  });

  it('identifies whole-city targeted boosts', () => {
    expect(boostIsCityTarget({ target_mode: 'city', target_city: 'Douala' })).toBe(true);
    expect(boostIsCityTarget({ target_mode: 'city', target_city: null })).toBe(false);
    expect(boostIsCityTarget({ target_mode: 'area', target_city: 'Douala' })).toBe(false);
  });
});

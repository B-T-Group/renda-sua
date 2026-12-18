import {
  adminBoostActions,
  adminBoostCanViewStats,
  adminBoostFilterCounts,
  adminBoostMatchesFilter,
  adminBoostPackageName,
  adminBoostSpendPercent,
  formatAdminBoostDate,
  isValidRejectReason,
} from './adminBoosts';

describe('adminBoosts helpers', () => {
  const items = [
    { status: 'paid' },
    { status: 'in_review' },
    { status: 'submitted' },
    { status: 'in_meta_review' },
    { status: 'active' },
    { status: 'paused' },
  ];

  it('groups statuses into the filter tabs including paused and completed', () => {
    expect(adminBoostFilterCounts(items, null)).toEqual({
      all: 6,
      review: 2,
      meta: 2,
      active: 1,
      paused: 1,
      completed: null,
    });
    expect(adminBoostFilterCounts(items, 3).completed).toBe(3);
    expect(adminBoostMatchesFilter('in_meta_review', 'meta')).toBe(true);
    expect(adminBoostMatchesFilter('paused', 'paused')).toBe(true);
    expect(adminBoostMatchesFilter('completed', 'completed')).toBe(true);
    expect(adminBoostMatchesFilter('completed', 'all')).toBe(false);
    expect(adminBoostMatchesFilter('active', 'review')).toBe(false);
  });

  it('offers only the actions the backend accepts', () => {
    const withBudget = { meta_spend_cad: 23, meta_spend_to_date_cad: 5 };
    const spent = { meta_spend_cad: 23, meta_spend_to_date_cad: 23 };
    expect(adminBoostActions({ status: 'in_review', meta_effective_status: null, ...withBudget })).toEqual(['approve', 'reject']);
    expect(adminBoostActions({ status: 'submitted', meta_effective_status: 'PAUSED', ...withBudget })).toEqual(['activate']);
    expect(adminBoostActions({ status: 'in_meta_review', meta_effective_status: 'PENDING_REVIEW', ...withBudget })).toEqual(['pause']);
    expect(adminBoostActions({ status: 'paid', meta_effective_status: null, ...withBudget })).toEqual([]);
    expect(adminBoostActions({ status: 'active', meta_effective_status: 'ACTIVE', ...withBudget })).toEqual(['pause']);
    expect(adminBoostActions({ status: 'active', meta_effective_status: 'ACTIVE', ...spent })).toEqual([]);
    expect(adminBoostActions({ status: 'paused', meta_effective_status: 'PAUSED', ...withBudget })).toEqual(['resume']);
    expect(adminBoostActions({ status: 'paused', meta_effective_status: 'PAUSED', ...spent })).toEqual([]);
    expect(adminBoostActions({ status: 'completed', meta_effective_status: 'PAUSED', ...spent })).toEqual([]);
  });

  it('shows View stats for submitted, meta review, active, paused, and completed boosts', () => {
    expect(adminBoostCanViewStats('in_review')).toBe(false);
    expect(adminBoostCanViewStats('paid')).toBe(false);
    expect(adminBoostCanViewStats('submitted')).toBe(true);
    expect(adminBoostCanViewStats('in_meta_review')).toBe(true);
    expect(adminBoostCanViewStats('active')).toBe(true);
    expect(adminBoostCanViewStats('paused')).toBe(true);
    expect(adminBoostCanViewStats('completed')).toBe(true);
  });

  it('names seeded packages with estimated pace and falls back to the id', () => {
    expect(adminBoostPackageName('boost_3d')).toBe('Starter · est. 3 days');
    expect(adminBoostPackageName('boost_3d', 'fr')).toBe('Découverte · env. 3 jours');
    expect(adminBoostPackageName('custom')).toBe('custom');
  });

  it('computes Meta spend percent', () => {
    expect(adminBoostSpendPercent('5.75', '23')).toBe(25);
    expect(adminBoostSpendPercent(30, 23)).toBe(100);
    expect(adminBoostSpendPercent(1, 0)).toBeNull();
    expect(adminBoostSpendPercent(null, null)).toBeNull();
  });

  it('formats missing dates as a dash', () => {
    expect(formatAdminBoostDate(null)).toBe('—');
    expect(formatAdminBoostDate('nope')).toBe('—');
  });

  it('validates the reject reason like the backend (3 to 1000 chars)', () => {
    expect(isValidRejectReason('  ab ')).toBe(false);
    expect(isValidRejectReason('abc')).toBe(true);
    expect(isValidRejectReason('x'.repeat(1001))).toBe(false);
  });
});

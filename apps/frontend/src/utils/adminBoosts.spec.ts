import {
  adminBoostActions,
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
  ];

  it('groups statuses into the filter tabs', () => {
    expect(adminBoostFilterCounts(items)).toEqual({ all: 5, review: 2, meta: 2, active: 1 });
    expect(adminBoostMatchesFilter('in_meta_review', 'meta')).toBe(true);
    expect(adminBoostMatchesFilter('active', 'review')).toBe(false);
  });

  it('offers only the actions the backend accepts', () => {
    expect(adminBoostActions({ status: 'in_review', meta_effective_status: null })).toEqual(['approve', 'reject']);
    expect(adminBoostActions({ status: 'submitted', meta_effective_status: 'PAUSED' })).toEqual(['activate']);
    // in_meta_review was already activated; activate would be refused.
    expect(adminBoostActions({ status: 'in_meta_review', meta_effective_status: 'PENDING_REVIEW' })).toEqual([]);
    expect(adminBoostActions({ status: 'paid', meta_effective_status: null })).toEqual([]);
    expect(adminBoostActions({ status: 'active', meta_effective_status: 'ACTIVE' })).toEqual(['pause']);
    expect(adminBoostActions({ status: 'active', meta_effective_status: 'PAUSED' })).toEqual([]);
  });

  it('names seeded packages and falls back to the id', () => {
    expect(adminBoostPackageName('boost_3d')).toBe('Starter, 3 days');
    expect(adminBoostPackageName('boost_3d', 'fr')).toBe('Découverte, 3 jours');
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

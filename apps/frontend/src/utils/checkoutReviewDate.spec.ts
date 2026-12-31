import { formatCheckoutReviewDate } from './checkoutReviewDate';

describe('checkout review date', () => {
  it('shows the selected calendar date in French', () => {
    expect(formatCheckoutReviewDate('2026-12-31', 'fr')).toBe(
      'jeudi 31 décembre 2026'
    );
  });

  it('shows the selected calendar date in English', () => {
    expect(formatCheckoutReviewDate('2027-01-01', 'en-US')).toBe(
      'Friday, January 1, 2027'
    );
  });

  it('preserves local formatting for timestamp values', () => {
    const value = new Date(2026, 11, 31, 12, 0, 0);
    expect(formatCheckoutReviewDate(value.toISOString(), 'fr')).toBe(
      'jeudi 31 décembre 2026'
    );
  });
});

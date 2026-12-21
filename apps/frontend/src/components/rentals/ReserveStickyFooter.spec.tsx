import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { buildReserveSummary } from '../../utils/rentals/reserveSummary';
import { ReserveStickyFooter } from './ReserveStickyFooter';

const t = (_key: string, fallback: string, vars?: Record<string, unknown>) =>
  fallback.replace(/\{\{(\w+)\}\}/g, (_m, k) => String(vars?.[k] ?? ''));

const feeSummary = () =>
  buildReserveSummary({
    mode: 'fee',
    windows: [{ start_at: '2026-11-28T14:00:00Z', end_at: '2026-11-28T18:00:00Z' }],
    quote: { currency: 'CAD', total: 40, securityDeposit: 20, lines: [] },
    booking: { reservation_fee_amount: 1 },
    listingZone: 'America/Toronto',
    isStripeRail: true,
    language: 'en',
    t,
  });

describe('ReserveStickyFooter', () => {
  it('shows pay today, pay at pickup and one short rule, with the full rules behind Details', () => {
    render(<ReserveStickyFooter summary={feeSummary()} />);
    expect(screen.getByText('Pay today')).toBeTruthy();
    expect(screen.getByText('$1.00')).toBeTruthy();
    expect(screen.getByText('Authorize a hold at pickup')).toBeTruthy();
    expect(screen.getByText('$39.00')).toBeTruthy();
    expect(
      screen.getByText(
        'Cancel before Fri 27 Nov: the $1.00 reservation fee is refunded. On the pickup day, the business keeps the $1.00 fee.'
      )
    ).toBeTruthy();
    expect(screen.queryByTestId('reserve-details-sheet')).toBeNull();
    fireEvent.click(screen.getByTestId('reserve-details-open'));
    expect(screen.getByTestId('reserve-details-sheet')).toBeTruthy();
    expect(screen.getByText(/Refunded if you cancel before Sat 28 Nov/)).toBeTruthy();
    expect(screen.getByText(/Kept by the business if you don’t come to pick up/)).toBeTruthy();
    expect(screen.getByText(/authorize a hold of \$39.00/)).toBeTruthy();
  });
});

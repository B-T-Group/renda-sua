/** Reserve now, pay at pickup: reserve sheet (fee on/off), booking payment card, card Pay & start. */
import React from 'react';
import { Linking } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { I18nextProvider } from 'react-i18next';
import { PaperProvider } from 'react-native-paper';
import { paperTheme } from '../../../theme/paperTheme';
import { ThemeProvider } from '../../../contexts/ThemeContext';
import i18n from '../../../i18n';
import type { ClientRentalRequestRow } from '../../../types/rentals';
import { PayAtPickupCard } from '../PayAtPickupCard';
import { RentalBookConfirmSheet } from '../RentalBookConfirmSheet';
import { RentalStartAction, RentalStartCard, type RentalStartCardProps, type StartCardBooking } from '../RentalStartCard';

const NOW = Date.parse('2026-11-28T15:00:00Z');

function offer(currency: string, total: number, booking: NonNullable<ClientRentalRequestRow['rental_booking']>): ClientRentalRequestRow {
  return {
    id: 'req-1',
    status: 'available',
    created_at: '2026-11-26T12:00:00Z',
    rental_selection_windows: [{ start_at: '2026-11-28T14:00:00Z', end_at: '2026-11-28T18:00:00Z' }],
    rental_pricing_snapshot: { currency, total, securityDeposit: currency === 'CAD' ? 180 : 0, lines: [], computedAt: '2026-11-26T12:00:00Z' },
    rental_location_listing: {
      id: 'l1',
      base_price_per_hour: 15,
      base_price_per_day: 0,
      business_location: { name: 'Sono Akwa' },
      rental_item: { name: 'JBL PartyBox 310', currency },
    },
    rental_booking: booking,
  } as unknown as ClientRentalRequestRow;
}

/** ThemeProvider outside PaperProvider, like the app, so Paper portals still see the theme. */
function renderWithProviders(ui: React.ReactElement) {
  return render(
    <ThemeProvider>
      <PaperProvider theme={paperTheme}>
        <I18nextProvider i18n={i18n}>{ui}</I18nextProvider>
      </PaperProvider>
    </ThemeProvider>
  );
}

function renderSheet(row: ClientRentalRequestRow, isStripeRail: boolean) {
  return renderWithProviders(
    <>
      <RentalBookConfirmSheet visible row={row} isStripeRail={isStripeRail} onDismiss={() => undefined} onConfirm={() => undefined} />
    </>
  );
}

describe('Reserve now, pay at pickup', () => {
  afterEach(() => void i18n.changeLanguage('en'));

  it('MoMo without a fee: nothing to pay today, Reserve · pay at pickup', async () => {
    await renderSheet(offer('XAF', 12000, { id: 'b1', status: 'proposed', reservation_fee_amount: 0 }), false);
    expect(screen.getByText('Reserve · pay at pickup')).toBeTruthy();
    expect(screen.getByText('No payment now')).toBeTruthy();
    expect(screen.queryByText(/Free cancellation until/)).toBeNull();
    expect(screen.getByTestId('reserve-row-cancel')).toBeTruthy();
    expect(screen.getByTestId('reserve-footer-today')).toBeTruthy();
    expect(screen.getByTestId('reserve-footer-pickup')).toBeTruthy();
    expect(screen.getByText('Pay at pickup')).toBeTruthy();
    expect(screen.getByText('Nothing is charged until you’ve seen the item')).toBeTruthy();
    expect(screen.queryByTestId('book-confirm-nothing-today')).toBeNull();
    expect(screen.queryByTestId('reserve-details-sheet')).toBeNull();
    await fireEvent.press(screen.getByTestId('reserve-details-open'));
    expect(screen.getByTestId('reserve-details-sheet')).toBeTruthy();
    expect(screen.getByText('Nothing to pay today')).toBeTruthy();
  });

  it('MoMo with a fee: Pay 150 FCFA & reserve and the refund rules', async () => {
    await renderSheet(offer('XAF', 12000, { id: 'b1', status: 'proposed', reservation_fee_amount: 150 }), false);
    expect(screen.getByText('Pay 150\u00a0FCFA & reserve')).toBeTruthy();
    expect(screen.getByText('After you check the item')).toBeTruthy();
    expect(screen.getByText(/Cancel before Fri 27 Nov: the 150/)).toBeTruthy();
    expect(screen.queryByTestId('book-confirm-fee-rules')).toBeNull();
    expect(screen.queryByText(/Refunded if you cancel before/)).toBeNull();
    expect(screen.queryByText(/Window 1/i)).toBeNull();
    await fireEvent.press(screen.getByTestId('reserve-details-open'));
    expect(screen.getByText(/Pay at pickup 11.850.FCFA, after you check the item/)).toBeTruthy();
    expect(screen.getByText(/Refunded if you cancel before Sat 28 Nov/)).toBeTruthy();
    expect(screen.getByText(/Kept by the business if you don’t come to pick up/)).toBeTruthy();
  });

  it('card market on the new path: no up-front hold, deposit at pickup', async () => {
    await renderSheet(offer('CAD', 60, { id: 'b1', status: 'proposed', card_pay_at_pickup: true, reservation_fee_amount: 1 }), true);
    expect(screen.getByText('Pay $1.00 & reserve')).toBeTruthy();
    expect(screen.getByText('Held on your card at pickup')).toBeTruthy();
    expect(screen.getByText('After you check the item · + $180.00 deposit hold')).toBeTruthy();
    expect(screen.queryByText(/Nothing is held on your card today/)).toBeNull();
    await fireEvent.press(screen.getByTestId('reserve-details-open'));
    expect(screen.getAllByText(/Nothing is held on your card today/)).toHaveLength(1);
    expect(screen.getByText(/2:00–6:00 PM/)).toBeTruthy();
    expect(screen.queryByText('Held on card')).toBeNull();
  });

  it('card market, legacy booking: keeps Continue to payment', async () => {
    await renderSheet(offer('CAD', 60, { id: 'b1', status: 'proposed' }), true);
    expect(screen.getByText('Continue to payment')).toBeTruthy();
  });

  it('booking card shows the paid fee and the amount due after the check', async () => {
    await renderWithProviders(
      <ThemeProvider>
        <PayAtPickupCard
          booking={{ status: 'reserved', currency: 'XAF', total_amount: 12000, payment_timing: 'pay_at_pickup', payment_status: 'pending', reservation_fee_amount: 150, reservation_fee_status: 'paid' }}
          format={(v) => `${v} FCFA`}
          itemCheck
          pickupDay="Sat 28 Nov"
        />
      </ThemeProvider>
    );
    expect(screen.getByText('Paid · reservation fee')).toBeTruthy();
    expect(screen.getByText('11850 FCFA')).toBeTruthy();
    expect(screen.getByText('Item check required')).toBeTruthy();
  });

  it('card Pay & start: charges rental − fee and holds the deposit', async () => {
    const booking: StartCardBooking = {
      status: 'reserved',
      start_at: '2026-11-28T14:00:00Z',
      end_at: '2026-11-28T18:00:00Z',
      start_opens_at: '2026-11-28T00:00:00Z',
      currency: 'CAD',
      total_amount: 60,
      payment_status: 'pending',
      payment_timing: 'pay_at_pickup',
      card_pay_at_pickup: true,
      reservation_fee_amount: 1,
      reservation_fee_status: 'paid',
      security_deposit_amount: 180,
    };
    const startProps: RentalStartCardProps = {
      booking,
      timeZone: 'America/Toronto',
      role: 'client',
      place: 'Sono',
      address: '12 Rue Principale, Montreal, QC, Canada',
      money: '$59.00',
      returnLabel: 'Sat 28 Nov · 6:00 PM',
      open: true,
      onOpen: () => undefined,
      onClose: () => undefined,
      onConfirm: () => undefined,
      now: NOW,
    };
    await renderWithProviders(
      <ThemeProvider>
        <RentalStartCard {...startProps} />
        <RentalStartAction {...startProps} />
      </ThemeProvider>
    );
    expect(screen.getAllByText('Authorize a hold · $59.00').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Reservation fee paid')).toBeTruthy();
    expect(screen.getByText('−$1.00')).toBeTruthy();
    expect(screen.getByText('Charged now')).toBeTruthy();
    expect(screen.getAllByText('$59.00').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Authorize $59.00 · start rental')).toBeTruthy();
    expect(screen.getByText('$239.00 on your card today · $180.00 of it is a hold')).toBeTruthy();
    expect(screen.getByText('Pick up your item · 2:00 PM')).toBeTruthy();
    expect(screen.queryByText(/held on your card/)).toBeNull();
    expect(screen.getByTestId('sticky-summary-address').props.children).toBe('12 Rue Principale, Montreal, QC, Canada');
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    expect(screen.getByTestId('sticky-summary-address').props.onPress).toBeUndefined();
    fireEvent.press(screen.getByLabelText(/^Get directions to /));
    expect(open).toHaveBeenCalledTimes(1);
    expect(String(open.mock.calls[0][0])).toMatch(/(daddr|destination|q)=12%20Rue%20Principale/);
    open.mockRestore();
  });
});

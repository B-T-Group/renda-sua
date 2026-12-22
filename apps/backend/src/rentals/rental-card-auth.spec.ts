import {
  capturableCardStatus,
  captureBeforeCoversEnd,
  cardCurrencyMatches,
  cardHoldMatches,
  chargeCaptureBefore,
  expectedCardHold,
} from './rental-card-auth';

describe('rental card authorization checks', () => {
  it('holds rental plus deposit at pickup after a paid fee', () => {
    expect(
      expectedCardHold({
        status: 'reserved',
        card_pay_at_pickup: true,
        total_amount: 60,
        security_deposit_amount: 0,
        reservation_fee_amount: 1,
        reservation_fee_status: 'paid',
      })
    ).toBe(59);
  });

  it('does not subtract an unpaid fee or a fee on a non-pickup booking', () => {
    expect(
      expectedCardHold({
        status: 'reserved',
        card_pay_at_pickup: true,
        total_amount: '60',
        security_deposit_amount: '10',
        reservation_fee_amount: 1,
        reservation_fee_status: 'pending',
      })
    ).toBe(70);
    expect(
      expectedCardHold({
        status: 'proposed',
        card_pay_at_pickup: true,
        total_amount: 60,
        security_deposit_amount: 10,
        reservation_fee_amount: 1,
        reservation_fee_status: 'paid',
      })
    ).toBe(70);
    expect(expectedCardHold({ total_amount: -5, security_deposit_amount: Number.NaN })).toBe(0);
  });

  it('treats a missing amount as a match so legacy webhooks still confirm', () => {
    expect(cardHoldMatches(60, 0)).toBe(true);
    expect(cardHoldMatches(60, 60)).toBe(true);
    expect(cardHoldMatches(60, 48)).toBe(false);
    expect(cardHoldMatches(60, 60.009)).toBe(true);
    expect(cardHoldMatches(60, 60.02)).toBe(false);
  });

  it('compares currencies only when both sides are present', () => {
    expect(cardCurrencyMatches('CAD', 'cad')).toBe(true);
    expect(cardCurrencyMatches('CAD', 'USD')).toBe(false);
    expect(cardCurrencyMatches('CAD', null)).toBe(true);
    expect(cardCurrencyMatches(' cad ', 'CAD')).toBe(true);
  });

  it('accepts a capturable or already captured PaymentIntent', () => {
    expect(capturableCardStatus('requires_capture')).toBe(true);
    expect(capturableCardStatus('succeeded')).toBe(true);
    expect(capturableCardStatus('requires_payment_method')).toBe(false);
  });

  it('rejects a hold whose capture deadline is before the rental end', () => {
    const end = new Date('2026-12-27T18:00:00.000Z');
    expect(captureBeforeCoversEnd(Date.parse('2026-12-28T00:00:00.000Z') / 1000, end)).toBe(true);
    expect(captureBeforeCoversEnd(Date.parse('2026-12-27T12:00:00.000Z') / 1000, end)).toBe(false);
    expect(captureBeforeCoversEnd(end.getTime() / 1000, end)).toBe(true);
    expect(captureBeforeCoversEnd(null, end)).toBe(true);
  });

  it('reads capture_before from the latest charge', () => {
    expect(
      chargeCaptureBefore({
        latest_charge: { payment_method_details: { card: { capture_before: 1790000000 } } },
      })
    ).toBe(1790000000);
    expect(
      chargeCaptureBefore({
        latest_charge: 'ch_123',
        charges: { data: [{ payment_method_details: { card: { capture_before: 1790000001 } } }] },
      })
    ).toBe(1790000001);
    expect(chargeCaptureBefore({ latest_charge: 'ch_123' })).toBeNull();
  });
});

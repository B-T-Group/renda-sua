import { describe, expect, it } from 'vitest';
import { resolveCompleteBarMode } from './completeOrderBar';
import { orderToPhaseInput, resolveOrderPhase } from './orderPhase';

type TestOrder = Parameters<typeof resolveCompleteBarMode>[0];

function modeFor(order: TestOrder) {
  const primary = resolveOrderPhase(orderToPhaseInput(order), 'client').primaryActionId;
  return resolveCompleteBarMode(order, primary);
}

const pickup = {
  fulfillment_method: 'pickup',
  payment_timing: 'pay_now',
  payment_status: 'paid',
};

describe('resolveCompleteBarMode', () => {
  it('greys the bar for a store pickup that is not ready yet', () => {
    for (const status of ['pending', 'confirmed', 'preparing']) {
      expect(modeFor({ ...pickup, current_status: status })).toBe('locked');
    }
  });

  it('slides when a paid pickup is ready', () => {
    expect(modeFor({ ...pickup, current_status: 'ready_for_pickup' })).toBe('slide');
  });

  it('slides for an authorised card pickup', () => {
    expect(
      modeFor({ ...pickup, payment_status: 'authorized', current_status: 'ready_for_pickup' })
    ).toBe('slide');
  });

  it('asks for a normal Pay now tap when the remainder is due at pickup', () => {
    expect(
      modeFor({
        fulfillment_method: 'pickup',
        payment_timing: 'pay_at_pickup',
        payment_status: 'pending',
        current_status: 'ready_for_pickup',
      })
    ).toBe('pay');
  });

  it('keeps the bar greyed (not Pay now) before a pay-at-pickup order is ready', () => {
    expect(
      modeFor({
        fulfillment_method: 'pickup',
        payment_timing: 'pay_at_pickup',
        payment_status: 'pending',
        current_status: 'preparing',
      })
    ).toBe('locked');
  });

  it('leaves delivery orders alone', () => {
    for (const status of ['pending', 'confirmed', 'preparing', 'ready_for_pickup', 'out_for_delivery']) {
      expect(
        modeFor({
          fulfillment_method: 'delivery',
          payment_timing: 'pay_now',
          payment_status: 'paid',
          current_status: status,
        })
      ).toBe('none');
    }
  });

  it('shows nothing once the order is finished or cancelled', () => {
    for (const status of ['complete', 'cancelled']) {
      expect(modeFor({ ...pickup, current_status: status })).toBe('none');
    }
  });

  it('does not grey the bar while a payment step still comes first', () => {
    expect(
      modeFor({ ...pickup, payment_status: 'pending', current_status: 'pending_payment' })
    ).toBe('none');
  });
});

describe('resolveCompleteBarMode for Cash at Pickup', () => {
  const cash = {
    fulfillment_method: 'pickup',
    payment_timing: 'pay_at_pickup',
    payment_status: 'pending',
    payment_method: 'cash_at_pickup',
  };

  it('never asks for Pay now when a cash order is ready for pickup', () => {
    expect(modeFor({ ...cash, current_status: 'ready_for_pickup' })).toBe('none');
  });

  it('never asks for Pay now on eat-in cash orders that are ready', () => {
    expect(
      modeFor({ ...cash, eat_in: true, current_status: 'ready_for_pickup' } as TestOrder)
    ).toBe('none');
  });

  it('keeps the normal Pay now tap for an unpaid pay-at-pickup order', () => {
    expect(
      modeFor({
        fulfillment_method: 'pickup',
        payment_timing: 'pay_at_pickup',
        payment_status: 'pending',
        payment_method: 'pay_at_pickup',
        current_status: 'ready_for_pickup',
      })
    ).toBe('pay');
  });
});

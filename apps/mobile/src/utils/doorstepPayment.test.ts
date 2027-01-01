import { describe, expect, it } from 'vitest';
import { getClientOrderJourney } from './clientOrderJourney';
import { canClientPayDoorstep } from './doorstepPayment';
import type { Order } from '../types/agent';
import en from '../i18n/locales/en.json';
import fr from '../i18n/locales/fr.json';

const nb = String.fromCharCode(160);
const order = (over: Record<string, unknown> = {}) =>
  ({
    id: 'o1',
    order_number: '27088938',
    fulfillment_method: 'delivery',
    current_status: 'picked_up',
    payment_method: 'cash_at_delivery',
    payment_timing: 'pay_at_delivery',
    payment_status: 'pending',
    total_amount: 5950,
    currency: 'XAF',
    client_doorstep_mobile_money_available: true,
    ...over,
  } as unknown as Order);

describe('unified Pay on delivery client instructions', () => {
  it.each(['picked_up', 'in_transit', 'out_for_delivery'])(
    'offers cash or Mobile Money and Pay now when %s',
    (current_status) => {
      const o = order({ current_status });
      const j = getClientOrderJourney(o);
      expect(j.nextKey).toBe('orders.doorstepPayment.next');
      expect(j.interpolation.amount).toBe(['5', '950', 'FCFA'].join(nb));
      expect(canClientPayDoorstep(o)).toBe(true);
    }
  );

  it('shows cash only and no Pay now when Mobile Money is inactive', () => {
    const o = order({ client_doorstep_mobile_money_available: false });
    expect(getClientOrderJourney(o).nextKey).toBe(
      'orders.doorstepPayment.nextCashOnly'
    );
    expect(canClientPayDoorstep(o)).toBe(false);
  });

  it.each([
    { current_status: 'assigned_to_agent' },
    { current_status: 'complete' },
    { current_status: 'cancelled' },
    { payment_status: 'paid' },
    { cash_collected_at: '2027-01-01T12:00:00Z' },
  ])('does not offer payment outside an unpaid delivery: %j', (over) => {
    const o = order(over);
    expect(canClientPayDoorstep(o)).toBe(false);
    expect(getClientOrderJourney(o).nextKey ?? '').not.toMatch(
      /^orders.doorstepPayment/
    );
  });

  it('keeps the existing instructions for legacy Mobile Money pay-at-delivery orders', () => {
    const o = order({ payment_method: 'pay_on_delivery' });
    expect(getClientOrderJourney(o).nextKey).toBe(
      'client.orderJourney.onTheWay.nextPayAtDelivery'
    );
    expect(
      getClientOrderJourney(
        order({
          payment_method: 'pay_on_delivery',
          current_status: 'out_for_delivery',
        })
      ).nextKey
    ).toBe('client.orderJourney.outForDelivery.nextPayAtDelivery');
    expect(canClientPayDoorstep(o)).toBe(false);
  });

  it('has the requested English and French copy', () => {
    expect(en.orders.doorstepPayment.next).toBe(
      'When they arrive, pay them {{amount}} in cash, or by Mobile Money with the Pay now button.'
    );
    expect(en.orders.doorstepPayment.nextCashOnly).toBe(
      'When they arrive, pay them {{amount}} in cash.'
    );
    expect(fr.orders.doorstepPayment.next).toBe(
      'À l’arrivée du livreur, payez-lui {{amount}} en espèces, ou par Mobile Money avec le bouton «' +
        nb +
        'Payer maintenant' +
        nb +
        '».'
    );
    expect(fr.orders.doorstepPayment.nextCashOnly).toBe(
      'À l’arrivée du livreur, payez-lui {{amount}} en espèces.'
    );
  });
});

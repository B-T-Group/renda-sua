import { describe, expect, it } from 'vitest';
import { cashPickupCopy } from './cashAtDelivery';

describe('cash pickup copy', () => {
  const order = {
    payment_method: 'cash_at_delivery',
    currency: 'XAF',
    merchant_cash_amount: 5000,
    client_cash_to_collect: 5950,
  };
  const norm = (value: string) => value.replace(/[ \u00a0\u202f]/g, ' ');

  it('tells the agent to pay the exact merchant amount and collect the items', () => {
    expect(norm(cashPickupCopy(order, 'en').title)).toBe(
      'Pay the merchant 5,000 FCFA in cash and collect the items'
    );
    expect(norm(cashPickupCopy(order, 'fr').title)).toBe(
      'Payez 5 000 FCFA en espèces au commerçant et récupérez les articles'
    );
    const fr = cashPickupCopy(order, 'fr').confirmation;
    expect(fr).toContain('Avez-vous payé');
    expect(fr.endsWith(String.fromCharCode(160) + '?')).toBe(true);
  });

  it('does not ask the agent to pay again after a legacy confirmation', () => {
    const copy = cashPickupCopy(
      { ...order, merchant_cash_paid_at: '2027-01-01T03:10:16Z' },
      'en'
    );
    expect(norm(copy.title)).toBe('You already paid the merchant 5,000 FCFA in cash');
    expect(copy.confirmation).toContain('already recorded');
  });

  it('does not show a zero amount when the list data has no merchant amount', () => {
    expect(cashPickupCopy({ payment_method: 'cash_at_delivery' }, 'en').title).toBe(
      'Pay the merchant in cash and collect the items'
    );
  });
});

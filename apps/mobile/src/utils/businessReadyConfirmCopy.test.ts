import { describe, expect, it } from 'vitest';
import { businessReadyConfirmMessage } from './businessReadyConfirmCopy';

const t = (_key: string, fallback?: string) => fallback ?? '';

describe('businessReadyConfirmMessage', () => {
  it('does not mention a pickup PIN for pay-at-confirm store pickup', () => {
    const message = businessReadyConfirmMessage(
      { fulfillment_method: 'pickup', pay_after_merchant_confirm: true },
      t,
      'delivery'
    );
    expect(message).toBe(
      'The customer will be notified their order is ready to collect at your store. When they arrive, ask them to tap Complete order in the app.'
    );
    expect(message).not.toMatch(/PIN/i);
  });

  it('does not mention a pickup PIN for prepaid store pickup', () => {
    const message = businessReadyConfirmMessage(
      { fulfillment_method: 'pickup', pay_after_merchant_confirm: false },
      t,
      'delivery'
    );
    expect(message).toBe(
      'The customer will be notified their order is ready to collect at your store.'
    );
    expect(message).not.toMatch(/PIN/i);
  });

  it('uses the delivery body when an agent will collect the order', () => {
    const message = businessReadyConfirmMessage(
      { fulfillment_method: 'delivery', pay_after_merchant_confirm: true },
      t,
      'The order will be ready for agent pickup.'
    );
    expect(message).toBe('The order will be ready for agent pickup.');
  });
});

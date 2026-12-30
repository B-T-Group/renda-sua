import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { CashAtPickupPaymentSelector } from './CashAtPickupPaymentSelector';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_key: string, defaultValue?: string, options?: Record<string, unknown>) =>
      typeof defaultValue === 'string'
        ? options
          ? defaultValue.replace(/\{\{(\w+)\}\}/g, (_, k) => String(options[k] ?? ''))
          : defaultValue
        : _key,
  }),
}));

describe('CashAtPickupPaymentSelector', () => {
  it('lets buyer toggle between Online Payment and Cash at Pickup in online-ready markets', () => {
    const onChange = jest.fn();
    render(
      <CashAtPickupPaymentSelector
        value="online"
        onChange={onChange}
        hasActiveOnlineRail={true}
        cashOnlyMarket={false}
        cashAtPickupEligible={true}
        onlineMethod="MOBILE_MONEY"
        maxCashOrderAmount={50000}
        currency="XAF"
        formatCurrency={(amt, cur) => `${amt} ${cur}`}
      />
    );

    expect(screen.getByTestId('payment-option-online')).toBeInTheDocument();
    expect(screen.getByTestId('payment-option-cash-at-pickup')).toBeInTheDocument();
    expect(screen.getByText('Free ($0 fee)')).toBeInTheDocument();
    expect(screen.getByText('Store limit: up to 50000 XAF per cash order')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('payment-option-cash-at-pickup'));
    expect(onChange).toHaveBeenCalledWith('cash_at_pickup');
  });

  it('hides online option and shows no-show reminder in cash-only markets', () => {
    render(
      <CashAtPickupPaymentSelector
        value="cash_at_pickup"
        onChange={jest.fn()}
        hasActiveOnlineRail={false}
        cashOnlyMarket={true}
        cashAtPickupEligible={true}
      />
    );

    expect(screen.queryByTestId('payment-option-online')).not.toBeInTheDocument();
    expect(screen.getByTestId('payment-option-cash-at-pickup')).toBeInTheDocument();
    expect(screen.getByTestId('cash-at-pickup-noshow-reminder')).toBeInTheDocument();
  });

  it('renders blocker alert and offers quick switch to online payment', () => {
    const onChange = jest.fn();
    render(
      <CashAtPickupPaymentSelector
        value="cash_at_pickup"
        onChange={onChange}
        hasActiveOnlineRail={true}
        cashOnlyMarket={false}
        cashAtPickupEligible={true}
        blocker={{ code: 'CASH_PICKUP_COOLDOWN', message: 'Paused until Jan 7' }}
      />
    );

    expect(screen.getByTestId('cash-at-pickup-blocker').textContent).toContain('Cash at Pickup is temporarily paused on your account due to missed pickups.');
    expect(screen.getByTestId('cash-at-pickup-blocker').textContent).not.toContain('Paused until Jan 7');
    fireEvent.click(screen.getByRole('button', { name: 'Pay online' }));
    expect(onChange).toHaveBeenCalledWith('online');
  });
});

import { ThemeProvider, createTheme } from '@mui/material/styles';
import { render, screen } from '@testing-library/react';
import React from 'react';
import { I18nextProvider } from 'react-i18next';
import i18n from '../../i18n';
import ClientOrderAlerts from './ClientOrderAlerts';

function show(order: Record<string, unknown>) {
  return render(
    <ThemeProvider theme={createTheme()}>
      <I18nextProvider i18n={i18n}>
        <ClientOrderAlerts order={order as never} />
      </I18nextProvider>
    </ThemeProvider>
  );
}

const ready = {
  id: 'o1',
  currency: 'XAF',
  current_status: 'ready_for_pickup',
  fulfillment_method: 'pickup',
  payment_timing: 'pay_now',
  payment_status: 'paid',
};

beforeEach(() => void i18n.changeLanguage('en'));

describe('ClientOrderAlerts: ready pickup banner', () => {
  it('shows the gold Complete order banner when a paid pickup is ready', () => {
    show(ready);
    const banner = screen.getByTestId('complete-order-banner');
    expect(banner.textContent).toContain('tap Complete order once you have it');
  });

  it('keeps the plain alert for a pay-at-pickup order that still needs paying', () => {
    show({ ...ready, payment_timing: 'pay_at_pickup', payment_status: 'pending' });
    expect(screen.queryByTestId('complete-order-banner')).toBeNull();
    expect(screen.getByText(/tap Pay and approve/)).toBeTruthy();
  });

  it('shows no gold banner before the order is ready', () => {
    show({ ...ready, current_status: 'preparing' });
    expect(screen.queryByTestId('complete-order-banner')).toBeNull();
  });
});

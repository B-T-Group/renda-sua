import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { CashAtDeliveryOrderCard } from './CashAtDeliveryOrderCard';

const mockPost = jest.fn();
let mockLanguage = 'en';
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ i18n: { language: mockLanguage } }),
}));
jest.mock('../../hooks/useApiClient', () => ({
  useApiClient: () => ({ post: mockPost }),
}));

const order = {
  id: 'order-1',
  payment_method: 'cash_at_delivery',
  currency: 'XAF',
  current_status: 'assigned_to_agent',
  merchant_cash_amount: 5000,
  merchant_cash_paid_at: null,
};

beforeEach(() => {
  mockPost.mockReset();
  mockLanguage = 'en';
});

it.each(['en', 'fr'])('shows only a pickup note to the agent in %s', (language) => {
  mockLanguage = language;
  render(<CashAtDeliveryOrderCard order={order} role="agent" />);
  expect(
    screen.getByText(language === 'en' ? /and collect the items/ : /et récupérez les articles/)
  ).toBeInTheDocument();
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
  expect(mockPost).not.toHaveBeenCalled();
});

it('keeps the merchant optional cash receipt confirmation', async () => {
  mockLanguage = 'fr';
  mockPost.mockResolvedValue({});
  render(<CashAtDeliveryOrderCard order={order} role="business" />);
  fireEvent.click(screen.getByRole('button', { name: 'Confirmer la réception en espèces' }));
  await waitFor(() =>
    expect(mockPost).toHaveBeenCalledWith(
      '/orders/order-1/cash-delivery/merchant-confirm-cash-received',
      {}
    )
  );
});

it('shows the agent a pending Mobile Money payment started by the client', () => {
  const pending = {
    ...order,
    current_status: 'picked_up',
    client_cash_to_collect: 5950,
    cash_delivery_pending_mobile_payment: { initiated_by: 'client', status: 'pending' },
  };
  const { rerender } = render(<CashAtDeliveryOrderCard order={pending as any} role="agent" />);
  expect(screen.getByText(/The client started a Mobile Money payment/)).toBeInTheDocument();
  rerender(
    <CashAtDeliveryOrderCard
      order={{ ...pending, current_status: 'out_for_delivery', cash_delivery_pending_mobile_payment: null } as any}
      role="agent"
    />
  );
  expect(screen.queryByTestId('web-agent-cash-delivery-mobile-pending')).toBeNull();
  expect(screen.getByTestId('web-agent-cash-delivery-card')).toBeInTheDocument();
});

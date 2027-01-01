import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { PaperProvider } from 'react-native-paper';
import { CashAtDeliveryAgentCard } from './CashAtDeliveryAgentCard';
import { agentApi } from '../../services/agentApi';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ i18n: { language: 'fr' }, t: (k: string, d?: string) => d ?? k }),
}));

jest.mock('../../services/agentApi', () => ({
  agentApi: {
    orders: {
      confirmMerchantCashPaidByAgent: jest.fn(),
      collectClientCashAndCompleteDelivery: jest.fn(),
    },
  },
}));

const confirm = agentApi.orders.confirmMerchantCashPaidByAgent as jest.Mock;

// Shape returned by GET /orders/:id for an agent: total_amount is stripped,
// cash amounts come as merchant_cash_amount / client_cash_to_collect.
const assignedOrder = {
  id: 'order-1',
  payment_method: 'cash_at_delivery',
  currency: 'XAF',
  current_status: 'assigned_to_agent',
  merchant_cash_amount: 5000,
  client_cash_to_collect: 5950,
  merchant_cash_paid_at: null,
};

async function show(order: Record<string, unknown>, onUpdated = jest.fn()) {
  const screen = await render(
    <PaperProvider>
      <CashAtDeliveryAgentCard order={order as any} onUpdated={onUpdated} />
    </PaperProvider>
  );
  return { screen, onUpdated };
}

beforeEach(() => jest.clearAllMocks());

it('shows the merchant cash amount from merchant_cash_amount', async () => {
  const { screen } = await show(assignedOrder);
  expect(screen.getByText(/Payez 5\s?000\s?FCFA en espèces au commerçant/)).toBeTruthy();
});

it('shows the confirmed state when the merchant cash payment is already recorded', async () => {
  const { screen } = await show({ ...assignedOrder, merchant_cash_paid_at: '2027-01-01T03:10:16Z' });
  expect(screen.getByTestId('agent-merchant-cash-confirmed')).toBeTruthy();
  expect(screen.queryByTestId('agent-confirm-merchant-cash-btn')).toBeNull();
});

it('confirms the payment and switches to the confirmed state', async () => {
  confirm.mockResolvedValue({ success: true });
  const { screen, onUpdated } = await show(assignedOrder);
  fireEvent.press(screen.getByTestId('agent-confirm-merchant-cash-btn'));
  await waitFor(() => expect(screen.getByTestId('agent-merchant-cash-confirmed')).toBeTruthy());
  expect(confirm).toHaveBeenCalledWith('order-1');
  expect(onUpdated).toHaveBeenCalled();
  expect(screen.getAllByText('Paiement en espèces au commerçant confirmé').length).toBeGreaterThan(1);
});

it('shows the error when confirmation fails', async () => {
  confirm.mockRejectedValue(new Error('Only the assigned agent can confirm merchant cash payment'));
  const { screen } = await show(assignedOrder);
  fireEvent.press(screen.getByTestId('agent-confirm-merchant-cash-btn'));
  await waitFor(() =>
    expect(
      screen.getAllByText('Only the assigned agent can confirm merchant cash payment').length
    ).toBeGreaterThan(0)
  );
  expect(screen.getByTestId('agent-confirm-merchant-cash-btn')).toBeTruthy();
});

it('shows the client cash to collect at delivery from client_cash_to_collect', async () => {
  const { screen } = await show({ ...assignedOrder, current_status: 'out_for_delivery' });
  expect(screen.getByText(/Encaissez 5\s?950\s?FCFA en espèces/)).toBeTruthy();
});

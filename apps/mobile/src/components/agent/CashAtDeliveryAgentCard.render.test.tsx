import React from 'react';
import { render } from '@testing-library/react-native';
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

it('shows an informational note with the merchant cash amount and no separate action', async () => {
  const { screen } = await show(assignedOrder);
  const note = screen.getByTestId('agent-cash-pickup-card');
  expect(note).toBeTruthy();
  expect(screen.getByText(/Payez 5.*000.*FCFA en espèces au commerçant et récupérez les articles/)).toBeTruthy();
  expect(screen.queryByTestId('agent-confirm-merchant-cash-btn')).toBeNull();
  expect(screen.queryByText('Confirmer le paiement en espèces')).toBeNull();
  expect(confirm).not.toHaveBeenCalled();
});

it('shows the confirmed state when the merchant cash payment is already recorded', async () => {
  const { screen } = await show({ ...assignedOrder, merchant_cash_paid_at: '2027-01-01T03:10:16Z' });
  expect(screen.getByTestId('agent-merchant-cash-confirmed')).toBeTruthy();
  expect(screen.queryByTestId('agent-confirm-merchant-cash-btn')).toBeNull();
});

it('shows the client cash to collect at delivery from client_cash_to_collect', async () => {
  const { screen } = await show({ ...assignedOrder, current_status: 'out_for_delivery' });
  expect(screen.getByText(/Encaissez 5\s?950\s?FCFA en espèces/)).toBeTruthy();
});

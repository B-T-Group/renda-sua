import { ThemeProvider, createTheme } from '@mui/material/styles';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { I18nextProvider } from 'react-i18next';
import i18n from '../../i18n';
import ClientActions from './ClientActions';

const mockCompletePickup = jest.fn();

jest.mock('../../hooks/useBackendOrders', () => ({
  useBackendOrders: () => ({
    completeClientPickup: mockCompletePickup,
    confirmOrderReceipt: jest.fn(),
    reportDeliveryProblem: jest.fn(),
    switchToPickup: jest.fn(),
    remindReady: jest.fn(),
  }),
}));
jest.mock('../../hooks/useClientReorderFlow', () => ({
  useClientReorderFlow: () => ({ enabled: false, sheetOpen: false }),
}));
jest.mock('../../hooks/useDeliveryConfirmation', () => ({
  useDeliveryConfirmation: () => ({ state: null, refetch: jest.fn() }),
}));
jest.mock('../dialogs/CancellationReasonModal', () => () => null);
jest.mock('../dialogs/ClientRefundRequestDialog', () => () => null);
jest.mock('../dialogs/RequestPayAtPickupPaymentDialog', () => () => null);
jest.mock('./ReorderCartConflictDialog', () => ({ ReorderCartConflictDialog: () => null }));
jest.mock('./ClientDeliveryPinButton', () => ({ ClientDeliveryPinButton: () => null }));
jest.mock('./ClientConfirmReceiptActions', () => () => null);
jest.mock('./EatInUnavailableNotice', () => ({ EatInUnavailableNotice: () => null }));

const ready = {
  id: 'o1',
  current_status: 'ready_for_pickup',
  fulfillment_method: 'pickup',
  payment_timing: 'pay_now',
  payment_status: 'paid',
};

function show(order: Record<string, unknown>, onActionComplete = jest.fn()) {
  return render(
    <ThemeProvider
      theme={createTheme({
        palette: { accent: { main: '#F5B91E', contrastText: '#1B1300' } } as never,
      })}
    >
      <I18nextProvider i18n={i18n}>
        <ClientActions order={order as never} onActionComplete={onActionComplete} />
      </I18nextProvider>
    </ThemeProvider>
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  mockCompletePickup.mockResolvedValue({ success: true });
  void i18n.changeLanguage('en');
});

describe('ClientActions: Complete order', () => {
  it('shows a Complete order button when a paid pickup is ready', () => {
    show(ready);
    expect(screen.getByRole('button', { name: 'Complete order' })).toBeTruthy();
  });

  it('asks before completing and does not call the endpoint yet', () => {
    show(ready);
    fireEvent.click(screen.getByRole('button', { name: 'Complete order' }));
    expect(screen.getByText('Complete this order?')).toBeTruthy();
    expect(screen.getByText('Only complete it once you have your order in hand.')).toBeTruthy();
    expect(mockCompletePickup).not.toHaveBeenCalled();
  });

  it('does nothing on Not yet', async () => {
    show(ready);
    fireEvent.click(screen.getByRole('button', { name: 'Complete order' }));
    fireEvent.click(screen.getByRole('button', { name: 'Not yet' }));
    await waitFor(() => expect(screen.queryByText('Complete this order?')).toBeNull());
    expect(mockCompletePickup).not.toHaveBeenCalled();
  });

  it('completes the order once after the client confirms', async () => {
    const onActionComplete = jest.fn();
    show(ready, onActionComplete);
    fireEvent.click(screen.getByRole('button', { name: 'Complete order' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, complete order' }));
    await waitFor(() => expect(onActionComplete).toHaveBeenCalledTimes(1));
    expect(mockCompletePickup).toHaveBeenCalledTimes(1);
    expect(mockCompletePickup).toHaveBeenCalledWith('o1');
  });

  it('offers Pay now, not Complete order, while the remainder is due at pickup', () => {
    show({ ...ready, payment_timing: 'pay_at_pickup', payment_status: 'pending' });
    expect(screen.getByRole('button', { name: 'Pay now' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Complete order' })).toBeNull();
  });

  it('shows nothing to complete before the order is ready', () => {
    show({ ...ready, current_status: 'preparing' });
    expect(screen.queryByRole('button', { name: 'Complete order' })).toBeNull();
  });
});

describe('ClientActions Cash at Pickup', () => {
  const cashReady = {
    id: 'cash-1',
    current_status: 'ready_for_pickup',
    fulfillment_method: 'pickup',
    payment_timing: 'pay_at_pickup',
    payment_status: 'pending',
    payment_method: 'cash_at_pickup',
  };

  it.each(['pending', 'confirmed', 'preparing', 'ready_for_pickup'])(
    'does not show Pay now for a cash order in %s',
    (status) => {
      show({ ...cashReady, current_status: status });
      expect(screen.queryByRole('button', { name: /pay now/i })).toBeNull();
    }
  );

  it('still lets the client cancel a cash order when allowed', () => {
    show(cashReady);
    expect(screen.getByRole('button', { name: /cancel order/i })).toBeTruthy();
  });

  it('still shows Pay now for an unpaid pay-at-pickup order that is ready', () => {
    show({ ...cashReady, payment_method: 'pay_at_pickup', payment_source: 'mobile_payment' });
    expect(screen.getByRole('button', { name: /pay now/i })).toBeTruthy();
  });
});

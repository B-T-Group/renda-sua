jest.mock('../../../services/agentApi', () => ({
  agentApi: {
    orders: {
      retryPayment: jest.fn(),
      clientCashDeliveryPayment: jest.fn(),
      getCancellationPreview: jest
        .fn()
        .mockResolvedValue({ cancellationFeePercent: 0 }),
    },
  },
}));
jest.mock('../../../services/mobilePaymentPhonesApi', () => ({
  mobilePaymentPhonesApi: {
    list: jest.fn().mockResolvedValue({
      data: {
        phones: [{ id: 'p2', phone_e164: '+237699111222', is_verified: false }],
      },
    }),
  },
}));
jest.mock('../../../components/dialogs/AddPaymentPhoneDialog', () => ({
  AddPaymentPhoneDialog: () => null,
}));

import React from 'react';
import {
  act,
  cleanup,
  fireEvent,
  render,
  waitFor,
} from '@testing-library/react-native';
import { PaperProvider } from 'react-native-paper';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    i18n: { language: 'en' },
    t: (k: string, d?: any, extra?: any) => {
      const opts = typeof d === 'object' ? d : extra;
      const base = typeof d === 'string' ? d : k;
      return opts
        ? Object.entries(opts).reduce(
            (acc: string, [key, value]) =>
              acc.split('{{' + key + '}}').join(String(value)),
            base
          )
        : base;
    },
  }),
}));

import { paperTheme } from '../../../theme/paperTheme';
import { ThemeProvider } from '../../../contexts/ThemeContext';
import type { Order } from '../../../types/agent';
import { agentApi } from '../../../services/agentApi';
import { mobilePaymentPhonesApi } from '../../../services/mobilePaymentPhonesApi';
import { ClientPayNowCard } from './ClientPayNowCard';
import { isAwaitingDeferredPayment } from '../../../utils/deferredPayment';
import { canClientPayDoorstep } from '../../../utils/doorstepPayment';

const retry = agentApi.orders.retryPayment as jest.Mock;

function order(over: Record<string, unknown> = {}): Order {
  return {
    id: 'o1',
    order_number: '30141783',
    current_status: 'assigned_to_agent',
    payment_status: 'pending',
    payment_timing: 'pay_now',
    fulfillment_method: 'delivery',
    pay_after_agent_assigned: true,
    assigned_agent_id: 'a1',
    payment_requested_at: new Date(Date.now() - 60_000).toISOString(),
    client_payment_phone: '+237650000099',
    client: { user: { phone_number: '+237670000000' } },
    currency: 'XAF',
    ...over,
  } as unknown as Order;
}

async function show(o: Order = order()) {
  const props = {
    onRefetch: jest.fn(),
    onNotify: jest.fn(),
    onAwaitingPayment: jest.fn(),
  };
  const screen = await render(
    <ThemeProvider>
      <PaperProvider theme={paperTheme}>
        {isAwaitingDeferredPayment(o) || canClientPayDoorstep(o) ? (
          <ClientPayNowCard order={o} {...props} />
        ) : null}
      </PaperProvider>
    </ThemeProvider>
  );
  return { screen, ...props };
}

beforeEach(() => {
  jest.clearAllMocks();
  retry.mockResolvedValue({
    success: true,
    result: 'sent',
    phone_masked: '+237 6** *** 099',
  });
});
afterEach(async () => {
  await cleanup();
});

it('starts payment with the order number and opens the approval screen', async () => {
  const { screen, onAwaitingPayment } = await show();
  expect(screen.getByText('Mobile Money request to ••••••0099')).toBeTruthy();
  expect(mobilePaymentPhonesApi.list).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByTestId('client-pay-now'));
  await waitFor(() => expect(onAwaitingPayment).toHaveBeenCalledTimes(1));
  expect(retry).toHaveBeenCalledWith('o1', {
    idempotency_key: expect.any(String),
  });
  expect(onAwaitingPayment).toHaveBeenCalledWith(
    expect.objectContaining({
      orderIds: ['o1'],
      phoneE164: '+237650000099',
      phoneMasked: '+237 6** *** 099',
      deferredPayment: true,
    })
  );
});

it('sends only one request on a double tap', async () => {
  let finish: (v: unknown) => void = () => undefined;
  retry.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      })
  );
  const { screen } = await show();
  await fireEvent.press(screen.getByTestId('client-pay-now'));
  await fireEvent.press(screen.getByTestId('client-pay-now'));
  expect(retry).toHaveBeenCalledTimes(1);
  await act(async () => finish({ success: true, result: 'sent' }));
});

it('asks for a number when the order has none and lets the client choose a saved one', async () => {
  const { screen, onAwaitingPayment } = await show(
    order({ client_payment_phone: null })
  );
  await fireEvent.press(screen.getByTestId('client-pay-now'));
  expect(retry).not.toHaveBeenCalled();
  await waitFor(() => expect(screen.getByText('+237699111222')).toBeTruthy());
  await fireEvent.press(screen.getByText('+237699111222'));
  await fireEvent.press(screen.getByTestId('client-pay-now'));
  await waitFor(() => expect(onAwaitingPayment).toHaveBeenCalled());
  expect(retry).toHaveBeenCalledWith('o1', {
    idempotency_key: expect.any(String),
    phone_number: '+237699111222',
  });
});

it('refreshes the order when the server says it is already paid', async () => {
  retry.mockResolvedValue({ success: true, result: 'paid' });
  const { screen, onRefetch, onAwaitingPayment } = await show();
  await fireEvent.press(screen.getByTestId('client-pay-now'));
  await waitFor(() => expect(onRefetch).toHaveBeenCalled());
  expect(onAwaitingPayment).not.toHaveBeenCalled();
});

it('shows the approval screen when a recent request is still pending', async () => {
  retry.mockResolvedValue({
    success: true,
    result: 'already_pending',
    retry_after_seconds: 40,
  });
  const { screen, onAwaitingPayment } = await show();
  await fireEvent.press(screen.getByTestId('client-pay-now'));
  await waitFor(() => expect(onAwaitingPayment).toHaveBeenCalled());
});

it('reuses the idempotency key after a network error', async () => {
  retry.mockRejectedValueOnce(new Error('Network request failed'));
  const { screen, onAwaitingPayment } = await show();
  await fireEvent.press(screen.getByTestId('client-pay-now'));
  await waitFor(() =>
    expect(screen.getByText('Network request failed')).toBeTruthy()
  );
  await fireEvent.press(screen.getByTestId('client-pay-now'));
  await waitFor(() => expect(onAwaitingPayment).toHaveBeenCalled());
  expect(retry.mock.calls[0][1].idempotency_key).toBe(
    retry.mock.calls[1][1].idempotency_key
  );
});

it('shows a translated error and refreshes when the server rejects an expired order', async () => {
  retry.mockRejectedValue(
    Object.assign(new Error('expired'), {
      status: 409,
      code: 'PAYMENT_WINDOW_EXPIRED',
    })
  );
  const { screen, onRefetch, onAwaitingPayment } = await show();
  await fireEvent.press(screen.getByTestId('client-pay-now'));
  await waitFor(() =>
    expect(screen.getByText('orders.payNowDeferred.expired')).toBeTruthy()
  );
  expect(onRefetch).toHaveBeenCalled();
  expect(onAwaitingPayment).not.toHaveBeenCalled();
});

it('hides Pay now after the deadline', async () => {
  const { screen } = await show(
    order({
      payment_requested_at: new Date(Date.now() - 16 * 60_000).toISOString(),
    })
  );
  expect(screen.queryByTestId('client-pay-now')).toBeNull();
});

it('offers Pay now for a confirmed restaurant order', async () => {
  const { screen, onAwaitingPayment } = await show(
    order({
      current_status: 'confirmed',
      pay_after_agent_assigned: false,
      pay_after_merchant_confirm: true,
      payment_requested_at: null,
      assigned_agent_id: undefined,
      order_items: [{ is_cooked_food: true }],
      order_status_history: [
        { status: 'confirmed', created_at: new Date().toISOString() },
      ],
    })
  );
  await fireEvent.press(screen.getByTestId('client-pay-now'));
  await waitFor(() => expect(onAwaitingPayment).toHaveBeenCalled());
});

it('starts a doorstep Mobile Money payment for a unified Pay on delivery order', async () => {
  const doorstep = agentApi.orders.clientCashDeliveryPayment as jest.Mock;
  doorstep.mockResolvedValue({
    success: true,
    result: 'sent',
    phone_masked: '+237 6** *** 099',
  });
  const { screen, onAwaitingPayment } = await show(
    order({
      current_status: 'picked_up',
      payment_method: 'cash_at_delivery',
      payment_timing: 'pay_at_delivery',
      pay_after_agent_assigned: false,
      client_doorstep_mobile_money_available: true,
      cash_delivery_pending_mobile_payment: {
        initiated_by: 'agent',
        status: 'pending',
      },
    })
  );
  expect(
    screen.getByText(
      'A Mobile Money payment request is waiting for your approval on your phone.'
    )
  ).toBeTruthy();
  await fireEvent.press(screen.getByTestId('client-pay-now'));
  await waitFor(() => expect(onAwaitingPayment).toHaveBeenCalledTimes(1));
  expect(doorstep).toHaveBeenCalledWith('o1', {
    idempotency_key: expect.any(String),
  });
  expect(doorstep).toHaveBeenCalledTimes(1);
  expect(retry).not.toHaveBeenCalled();
  expect(onAwaitingPayment).toHaveBeenCalledWith(
    expect.objectContaining({ orderIds: ['o1'], doorstepPayment: true })
  );
});

it('shows a cooldown error for a doorstep payment', async () => {
  (agentApi.orders.clientCashDeliveryPayment as jest.Mock).mockRejectedValue(
    Object.assign(new Error('rate limited'), {
      status: 429,
      code: 'RETRY_RATE_LIMITED',
    })
  );
  const { screen, onAwaitingPayment } = await show(
    order({
      current_status: 'out_for_delivery',
      payment_method: 'cash_at_delivery',
      pay_after_agent_assigned: false,
      client_doorstep_mobile_money_available: true,
    })
  );
  await fireEvent.press(screen.getByTestId('client-pay-now'));
  await waitFor(() =>
    expect(screen.getByText('orders.payNowDeferred.rateLimited')).toBeTruthy()
  );
  expect(onAwaitingPayment).not.toHaveBeenCalled();
});

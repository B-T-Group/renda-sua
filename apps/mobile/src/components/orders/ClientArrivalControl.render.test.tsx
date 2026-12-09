/**
 * Eat-in "I'm here": the button, the checked-in state with Undo, optimistic
 * update, rollback with friendly copy, and one tap = one request.
 */
import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { I18nextProvider } from 'react-i18next';
import { PaperProvider } from 'react-native-paper';
import i18n from '@/i18n';
import { paperTheme } from '@/theme/paperTheme';
import { ThemeProvider } from '../../contexts/ThemeContext';
import { agentApi } from '../../services/agentApi';
import { ClientArrivalControl } from './ClientArrivalControl';
import { OrderArrivedBadge, OrderArrivedBanner } from '../business/OrderArrivedBadge';

jest.mock('../../services/agentApi', () => ({
  agentApi: { orders: { markArrived: jest.fn(), undoArrived: jest.fn() } },
}));

const mark = jest.mocked(agentApi.orders.markArrived);
const undo = jest.mocked(agentApi.orders.undoArrived);

const AT = new Date(2026, 11, 9, 12, 52).toISOString();
const order = { id: 'o1', eat_in: true, current_status: 'preparing', table_label: 'T4' };

function wrap(node: React.ReactElement) {
  return (
    <ThemeProvider>
      <PaperProvider theme={paperTheme}>
        <I18nextProvider i18n={i18n}>{node}</I18nextProvider>
      </PaperProvider>
    </ThemeProvider>
  );
}

/** Re-renders with the patched order, like the screen does after onPatch. */
function Harness({ initial }: { initial: Record<string, unknown> }) {
  const [o, setO] = React.useState(initial);
  return (
    <ClientArrivalControl
      order={o as never}
      onPatch={(p) => setO((prev) => ({ ...prev, ...p }))}
    />
  );
}

beforeEach(async () => {
  jest.clearAllMocks();
  await i18n.changeLanguage('en');
});

it('shows nothing when check-in does not apply', async () => {
  await render(wrap(<ClientArrivalControl order={{ ...order, current_status: 'complete' }} />));
  expect(screen.queryByTestId('arrival-control')).toBeNull();
  await render(wrap(<ClientArrivalControl order={{ ...order, eat_in: false }} />));
  expect(screen.queryByTestId('arrival-control')).toBeNull();
});

it('offers the button with its hint, then checks in at once and shows the table with Undo', async () => {
  mark.mockResolvedValue({ success: true, order_id: 'o1', client_arrived_at: AT, changed: true });
  await render(wrap(<Harness initial={order} />));
  expect(screen.getByText('I’m here')).toBeTruthy();
  expect(screen.getByText('Tap when you arrive. The restaurant gets a notice.')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('arrival-button'));
  await waitFor(() => expect(screen.getByText('You’re checked in · Table T4')).toBeTruthy());
  expect(mark).toHaveBeenCalledWith('o1');
  expect(screen.getByTestId('arrival-undo')).toBeTruthy();
});

it('undoes the check-in and brings the button back', async () => {
  undo.mockResolvedValue({ success: true, order_id: 'o1', client_arrived_at: null, changed: true });
  await render(wrap(<Harness initial={{ ...order, client_arrived_at: AT }} />));
  await fireEvent.press(screen.getByTestId('arrival-undo'));
  await waitFor(() => expect(screen.getByTestId('arrival-button')).toBeTruthy());
  expect(undo).toHaveBeenCalledWith('o1');
});

it('ignores taps while the request is in flight', async () => {
  let resolve!: (v: never) => void;
  mark.mockReturnValue(new Promise((r) => (resolve = r as never)) as never);
  await render(wrap(<Harness initial={order} />));
  await fireEvent.press(screen.getByTestId('arrival-button'));
  // While the request is in flight Undo is disabled, so a second tap does nothing.
  await fireEvent.press(screen.getByTestId('arrival-undo'));
  expect(mark).toHaveBeenCalledTimes(1);
  expect(undo).not.toHaveBeenCalled();
  await act(async () => resolve({ success: true, order_id: 'o1', client_arrived_at: AT, changed: true } as never));
});

it('rolls back and explains when the order has closed meanwhile', async () => {
  mark.mockRejectedValue(Object.assign(new Error('x'), { code: 'ARRIVED_ORDER_NOT_ACTIVE' }));
  await render(wrap(<Harness initial={order} />));
  await fireEvent.press(screen.getByTestId('arrival-button'));
  await waitFor(() =>
    expect(screen.getByText('This order is no longer open, so check-in is closed.')).toBeTruthy()
  );
  expect(screen.getByTestId('arrival-button')).toBeTruthy();
  expect(screen.queryByTestId('arrival-checked-in')).toBeNull();
});

it('says to try again on a network failure', async () => {
  mark.mockRejectedValue(new Error('Network request failed'));
  await render(wrap(<Harness initial={order} />));
  await fireEvent.press(screen.getByTestId('arrival-button'));
  await waitFor(() => expect(screen.getByTestId('arrival-error')).toBeTruthy());
  expect(screen.getByText(/Check your connection and try again/)).toBeTruthy();
});

it('reads in French with vous and no table', async () => {
  await i18n.changeLanguage('fr');
  await render(wrap(<ClientArrivalControl order={{ ...order, table_label: null, client_arrived_at: AT }} />));
  expect(screen.getByText('Votre arrivée est signalée')).toBeTruthy();
  expect(screen.getByText(/Le restaurant sait que vous êtes là/)).toBeTruthy();
  expect(screen.getByText('Retirer')).toBeTruthy();
});

describe('business side', () => {
  it('badge shows the arrival time on an open order only', async () => {
    await render(wrap(<OrderArrivedBadge order={{ ...order, client_arrived_at: AT }} />));
    expect(screen.getByText(/^Arrived · 12:52/)).toBeTruthy();
    await render(wrap(<OrderArrivedBadge order={{ ...order, current_status: 'complete', client_arrived_at: AT }} />));
    expect(screen.queryByTestId('order-arrived-badge')).toBeNull();
  });

  it('banner names the customer, the time and the table', async () => {
    await render(
      wrap(
        <OrderArrivedBanner
          order={{ ...order, client_arrived_at: AT, client: { user: { first_name: 'Amina' } } }}
        />
      )
    );
    expect(screen.getByText('Amina is here')).toBeTruthy();
    expect(screen.getByText(/Arrived 12:52.*· Table T4/)).toBeTruthy();
  });

  it('banner works without a name or table, in French', async () => {
    await i18n.changeLanguage('fr');
    await render(wrap(<OrderArrivedBanner order={{ ...order, table_label: null, client_arrived_at: AT }} />));
    expect(screen.getByText('Le client est là')).toBeTruthy();
    expect(screen.getByText(/^Arrivée à 12/)).toBeTruthy();
  });
});

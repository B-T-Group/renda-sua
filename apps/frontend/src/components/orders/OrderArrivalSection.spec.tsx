import { ThemeProvider, createTheme } from '@mui/material/styles';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { I18nextProvider } from 'react-i18next';
import i18n from '../../i18n';
import {
  ClientArrivalControl,
  OrderArrivalSection,
  OrderArrivedBadge,
  OrderArrivedBanner,
} from './OrderArrivalSection';

const mockPost = jest.fn();
const mockDelete = jest.fn();

jest.mock('../../hooks/useApiClient', () => ({
  useApiClient: () => ({ post: mockPost, delete: mockDelete }),
}));

const AT = new Date(2026, 11, 9, 12, 52).toISOString();
const order = { id: 'o1', eat_in: true, current_status: 'preparing', table_label: 'T4' };

function wrap(node: React.ReactNode) {
  return (
    <ThemeProvider theme={createTheme()}>
      <I18nextProvider i18n={i18n}>{node}</I18nextProvider>
    </ThemeProvider>
  );
}

/** Re-renders with the patched order, like the page does after onPatch. */
function Harness({ initial }: { initial: Record<string, unknown> }) {
  const [o, setO] = React.useState(initial);
  return (
    <ClientArrivalControl
      order={o as never}
      onPatch={(p) => setO((prev) => ({ ...prev, ...p }))}
    />
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  void i18n.changeLanguage('en');
});

describe('ClientArrivalControl', () => {
  it('shows nothing when check-in does not apply', () => {
    const { container } = render(
      wrap(<ClientArrivalControl order={{ ...order, current_status: 'complete' }} onPatch={jest.fn()} />)
    );
    expect(container.querySelector('[data-testid="arrival-control"]')).toBeNull();
  });

  it('checks in at once, shows the table and Undo, and posts once', async () => {
    mockPost.mockResolvedValue({ data: { success: true, client_arrived_at: AT, changed: true } });
    render(wrap(<Harness initial={order} />));
    expect(screen.getByText('Tap when you arrive. The restaurant gets a notice.')).toBeTruthy();
    fireEvent.click(screen.getByTestId('arrival-button'));
    await waitFor(() => expect(screen.getByText('You’re checked in · Table T4')).toBeTruthy());
    expect(mockPost).toHaveBeenCalledTimes(1);
    expect(mockPost.mock.calls[0][0]).toBe('/orders/o1/arrived');
    expect(screen.getByTestId('arrival-undo')).toBeTruthy();
  });

  it('undoes the check-in and brings the button back', async () => {
    mockDelete.mockResolvedValue({ data: { success: true, client_arrived_at: null, changed: true } });
    render(wrap(<Harness initial={{ ...order, client_arrived_at: AT }} />));
    fireEvent.click(screen.getByTestId('arrival-undo'));
    await waitFor(() => expect(screen.getByTestId('arrival-button')).toBeTruthy());
    expect(mockDelete).toHaveBeenCalledWith('/orders/o1/arrived');
  });

  it('rolls back and explains when the order has closed meanwhile', async () => {
    mockPost.mockRejectedValue({ response: { data: { success: false, error: 'ARRIVED_ORDER_NOT_ACTIVE' } } });
    render(wrap(<Harness initial={order} />));
    fireEvent.click(screen.getByTestId('arrival-button'));
    await waitFor(() =>
      expect(screen.getByText('This order is no longer open, so check-in is closed.')).toBeTruthy()
    );
    expect(screen.getByTestId('arrival-button')).toBeTruthy();
    expect(screen.queryByTestId('arrival-checked-in')).toBeNull();
  });

  it('says to try again on a network failure', async () => {
    mockPost.mockRejectedValue(new Error('Network Error'));
    render(wrap(<Harness initial={order} />));
    fireEvent.click(screen.getByTestId('arrival-button'));
    await waitFor(() => expect(screen.getByTestId('arrival-error')).toBeTruthy());
    expect(screen.getByText(/Check your connection and try again/)).toBeTruthy();
  });
});

describe('business side', () => {
  it('badge shows the arrival time on an open order only', () => {
    const { rerender } = render(wrap(<OrderArrivedBadge order={{ ...order, client_arrived_at: AT }} />));
    expect(screen.getByTestId('order-arrived-badge').textContent).toMatch(/^Arrived · 12:52/);
    rerender(wrap(<OrderArrivedBadge order={{ ...order, current_status: 'complete', client_arrived_at: AT }} />));
    expect(screen.queryByTestId('order-arrived-badge')).toBeNull();
  });

  it('banner names the customer, the time and the table', () => {
    render(
      wrap(
        <OrderArrivedBanner
          order={{ ...order, client_arrived_at: AT, client: { user: { first_name: 'Amina' } } }}
        />
      )
    );
    expect(screen.getByText('Amina is here')).toBeTruthy();
    expect(screen.getByText(/Arrived 12:52.*· Table T4/)).toBeTruthy();
  });

  it('the section shows the button to a client and the banner to the business', () => {
    const { rerender } = render(
      wrap(<OrderArrivalSection order={order} persona="client" onPatch={jest.fn()} />)
    );
    expect(screen.getByTestId('arrival-button')).toBeTruthy();
    rerender(
      wrap(
        <OrderArrivalSection
          order={{ ...order, client_arrived_at: AT }}
          persona="business"
          onPatch={jest.fn()}
        />
      )
    );
    expect(screen.getByTestId('order-arrived-banner')).toBeTruthy();
    expect(screen.queryByTestId('arrival-button')).toBeNull();
    rerender(wrap(<OrderArrivalSection order={order} persona="agent" onPatch={jest.fn()} />));
    expect(screen.queryByTestId('arrival-control')).toBeNull();
  });
});

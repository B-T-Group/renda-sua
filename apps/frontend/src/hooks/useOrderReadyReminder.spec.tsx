import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import {
  OrderReadyReminderProvider,
  useOrderReadyReminder,
} from './useOrderReadyReminder';

const mockApi = { get: jest.fn(), post: jest.fn() };
let mockProfile = { userType: 'business', isDelegationContext: false };

jest.mock('./useApiClient', () => ({ useApiClient: () => mockApi }));
jest.mock('../contexts/UserProfileContext', () => ({
  useUserProfileContext: () => mockProfile,
}));

type Listener = (e: MessageEvent) => void;
const listeners = new Set<Listener>();
Object.defineProperty(navigator, 'serviceWorker', {
  configurable: true,
  value: {
    addEventListener: (_: string, l: Listener) => listeners.add(l),
    removeEventListener: (_: string, l: Listener) => listeners.delete(l),
  },
});
const sendFromSw = (data: Record<string, unknown>) =>
  act(async () => {
    listeners.forEach((l) => l({ data } as MessageEvent));
    await Promise.resolve();
  });

const OID = '11111111-1111-4111-8111-111111111111';

function Probe() {
  const r = useOrderReadyReminder();
  const loc = useLocation();
  return (
    <div>
      <span data-testid="state">{r.visible ? r.uiState : 'closed'}</span>
      <span data-testid="num">{r.payload?.orderNumber ?? ''}</span>
      <span data-testid="kind">{String(r.payload?.reminderKind ?? '')}</span>
      <span data-testid="err">{r.failed ? r.error ?? 'failed' : ''}</span>
      <span data-testid="path">{loc.pathname + loc.search}</span>
      <button onClick={() => void r.confirmReady()}>yes</button>
      <button onClick={r.dismiss}>notyet</button>
      <button onClick={r.viewOrder}>view</button>
    </div>
  );
}

function mount(initial = '/dashboard') {
  return render(
    <MemoryRouter initialEntries={[initial]}>
      <OrderReadyReminderProvider>
        <Probe />
      </OrderReadyReminderProvider>
    </MemoryRouter>
  );
}

const reminder = (over: Record<string, unknown> = {}) => ({
  type: 'order-ready-reminder',
  orderId: OID,
  orderNumber: 'ORD-1',
  itemName: 'Jollof Rice',
  itemCount: 1,
  pickupAt: '2026-12-08T17:30:00.000Z',
  reminderKind: 30,
  url: `/orders/${OID}`,
  ...over,
});

describe('OrderReadyReminderProvider', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    listeners.clear();
    mockProfile = { userType: 'business', isDelegationContext: false };
    mockApi.get.mockResolvedValue({
      data: { success: true, order: { id: OID, current_status: 'confirmed' } },
    });
    mockApi.post.mockResolvedValue({ data: { success: true } });
  });

  it('opens on a push message, reads the order once, and asks', async () => {
    mount();
    await sendFromSw(reminder());
    await waitFor(() => expect(screen.getByTestId('state').textContent).toBe('ask'));
    expect(mockApi.get).toHaveBeenCalledTimes(1);
    expect(mockApi.get).toHaveBeenCalledWith(`/orders/${OID}`);
  });

  it('Yes marks the order ready with the order page endpoint', async () => {
    mount();
    await sendFromSw(reminder());
    await waitFor(() => expect(screen.getByTestId('state').textContent).toBe('ask'));
    fireEvent.click(screen.getByText('yes'));
    await waitFor(() => expect(screen.getByTestId('state').textContent).toBe('done'));
    expect(mockApi.post).toHaveBeenCalledWith('/orders/complete_preparation', { orderId: OID });
  });

  it('uses the delegate endpoints for a delegate reminder', async () => {
    mockProfile = { userType: 'business', isDelegationContext: true };
    mount();
    await sendFromSw(reminder({ url: `/delegate/orders/${OID}` }));
    await waitFor(() => expect(screen.getByTestId('state').textContent).toBe('ask'));
    expect(mockApi.get).toHaveBeenCalledWith(`/delegate/orders/${OID}`);
    fireEvent.click(screen.getByText('yes'));
    await waitFor(() => expect(screen.getByTestId('state').textContent).toBe('done'));
    expect(mockApi.post).toHaveBeenCalledWith('/delegate/orders/complete_preparation', {
      orderId: OID,
    });
  });

  it('Not yet just closes: nothing is posted', async () => {
    mount();
    await sendFromSw(reminder());
    await waitFor(() => expect(screen.getByTestId('state').textContent).toBe('ask'));
    fireEvent.click(screen.getByText('notyet'));
    expect(screen.getByTestId('state').textContent).toBe('closed');
    expect(mockApi.post).not.toHaveBeenCalled();
  });

  it('shows already-ready without offering to mark it', async () => {
    mockApi.get.mockResolvedValue({
      data: { success: true, order: { id: OID, current_status: 'ready_for_pickup' } },
    });
    mount();
    await sendFromSw(reminder());
    await waitFor(() => expect(screen.getByTestId('state').textContent).toBe('already_ready'));
    expect(mockApi.post).not.toHaveBeenCalled();
  });

  it('still asks when the order read fails, and surfaces a failed Yes', async () => {
    mockApi.get.mockRejectedValue(new Error('offline'));
    mockApi.post.mockRejectedValue({
      response: { data: { message: 'Order is not in a state that can be marked ready' } },
    });
    mount();
    await sendFromSw(reminder());
    await waitFor(() => expect(screen.getByTestId('state').textContent).toBe('ask'));
    fireEvent.click(screen.getByText('yes'));
    await waitFor(() =>
      expect(screen.getByTestId('err').textContent).toContain(
        'Order is not in a state that can be marked ready'
      )
    );
    expect(screen.getByTestId('state').textContent).toBe('ask');
  });

  it('does not reopen a closed reminder on a repeat push, but a click does', async () => {
    mount();
    await sendFromSw(reminder());
    await waitFor(() => expect(screen.getByTestId('state').textContent).toBe('ask'));
    fireEvent.click(screen.getByText('notyet'));
    await sendFromSw(reminder());
    expect(screen.getByTestId('state').textContent).toBe('closed');
    await sendFromSw(reminder({ fromClick: true }));
    await waitFor(() => expect(screen.getByTestId('state').textContent).toBe('ask'));
  });

  it('a later reminder for the same order replaces the earlier one', async () => {
    mount();
    await sendFromSw(reminder({ reminderKind: 30 }));
    await waitFor(() => expect(screen.getByTestId('kind').textContent).toBe('30'));
    await sendFromSw(reminder({ reminderKind: 15 }));
    await waitFor(() => expect(screen.getByTestId('kind').textContent).toBe('15'));
  });

  it('ignores reminders for the wrong persona and non-business users', async () => {
    mockProfile = { userType: 'client', isDelegationContext: false };
    mount();
    await sendFromSw(reminder());
    expect(screen.getByTestId('state').textContent).toBe('closed');

    listeners.clear();
    mockProfile = { userType: 'business', isDelegationContext: false };
    mount();
    await sendFromSw(reminder({ url: `/delegate/orders/${OID}` }));
    expect(screen.getAllByTestId('state')[1].textContent).toBe('closed');
    expect(mockApi.get).not.toHaveBeenCalled();
  });

  it('opens from ?readyReminder on the order page (click with no window open) and strips it on close', async () => {
    mount(`/orders/${OID}?readyReminder=15`);
    await waitFor(() => expect(screen.getByTestId('state').textContent).toBe('ask'));
    expect(screen.getByTestId('kind').textContent).toBe('15');
    fireEvent.click(screen.getByText('notyet'));
    await waitFor(() => expect(screen.getByTestId('path').textContent).toBe(`/orders/${OID}`));
    expect(screen.getByTestId('path').textContent).not.toContain('readyReminder');
  });

  it('View order closes the dialog and opens the order page for that persona', async () => {
    mockProfile = { userType: 'business', isDelegationContext: true };
    mount();
    await sendFromSw(reminder({ url: `/delegate/orders/${OID}` }));
    await waitFor(() => expect(screen.getByTestId('state').textContent).toBe('ask'));
    fireEvent.click(screen.getByText('view'));
    expect(screen.getByTestId('state').textContent).toBe('closed');
    expect(screen.getByTestId('path').textContent).toBe(`/delegate/orders/${OID}`);
  });
});

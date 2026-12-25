jest.mock('expo-crypto', () => ({ digestStringAsync: jest.fn(), CryptoDigestAlgorithm: {} }));

import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { renderWithProviders } from '@/__tests__/test-utils';
import { ThemeProvider } from '@/contexts/ThemeContext';
import type { BusinessOrder } from '@/types/business/orders';
import { businessApi } from '@/services/businessApi';
import { BusinessOrderRowActions } from './BusinessOrderRowActions';
import { BusinessCashPickupBanner } from './BusinessCashPickupBanner';
import { PickupNoshowSheet } from './PickupNoshowSheet';

jest.mock('lottie-react-native', () => {
  const React = require('react');
  const { View } = require('react-native');
  return { __esModule: true, default: (props: any) => React.createElement(View, props) };
});
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn() }),
}));
jest.mock('@/stores/RootStore', () => ({
  useStore: () => ({
    persona: { activeDelegation: null },
    ftue: { convertNudge: jest.fn(async () => undefined) },
  }),
}));
jest.mock('@/hooks/useIsStripeRail', () => ({
  useIsStripeRail: () => ({ isStripeRail: false, isKnownMobileMoneyRail: true }),
}));

const cashOrder = {
  id: 'ord-cash-1',
  order_number: '78825752',
  business_id: 'biz-1',
  created_at: '2026-12-24T10:00:00.000Z',
  current_status: 'ready_for_pickup',
  fulfillment_method: 'pickup',
  payment_method: 'cash_at_pickup',
  currency: 'XAF',
  business_net_total: 186,
  subtotal: 186,
  total_amount: 186,
} as unknown as BusinessOrder;

function deferred<T = void>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const COMPLETING = 'Completing order…';
const RECORDING = 'Recording no-show…';

const wrap = (ui: React.ReactElement) => renderWithProviders(<ThemeProvider>{ui}</ThemeProvider>);

async function openCashConfirm() {
  await fireEvent.press(screen.getByText('Cash received — Complete order'));
  await waitFor(() => expect(screen.getByText('Confirm & Complete')).toBeTruthy());
}

describe('Cash at Pickup blocking loading overlay (orders list / home card actions)', () => {
  afterEach(() => jest.restoreAllMocks());

  it('blocks the screen after Confirm & Complete until the mutation and the refresh finish', async () => {
    const mutation = deferred();
    const refresh = deferred();
    const complete = jest
      .spyOn(businessApi.orders, 'completeCashPickup')
      .mockReturnValue(mutation.promise as never);
    const onSuccess = jest.fn(() => refresh.promise);

    await wrap(<BusinessOrderRowActions order={cashOrder} onSuccess={onSuccess} />);
    await openCashConfirm();
    void fireEvent.press(screen.getByText('Confirm & Complete'));

    await waitFor(() => expect(screen.getByText(COMPLETING)).toBeTruthy());
    expect(screen.queryByText('Confirm & Complete')).toBeNull();
    expect(complete).toHaveBeenCalledTimes(1);

    mutation.resolve();
    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
    // Mutation done but refresh still pending: still blocked.
    expect(screen.getByText(COMPLETING)).toBeTruthy();

    refresh.resolve();
    await new Promise((r) => setTimeout(r, 300));
    await waitFor(() => expect(screen.queryByText(COMPLETING)).toBeNull());
  });

  it('clears the blocking overlay when the cash completion fails', async () => {
    const mutation = deferred();
    jest.spyOn(businessApi.orders, 'completeCashPickup').mockReturnValue(mutation.promise as never);
    const onSuccess = jest.fn();

    await wrap(<BusinessOrderRowActions order={cashOrder} onSuccess={onSuccess} />);
    await openCashConfirm();
    void fireEvent.press(screen.getByText('Confirm & Complete'));
    await waitFor(() => expect(screen.getByText(COMPLETING)).toBeTruthy());

      mutation.reject(new Error('Cash pickup failed'));
    await waitFor(() => expect(screen.queryByText(COMPLETING)).toBeNull());
    expect(onSuccess).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByText('Cash pickup failed')).toBeTruthy());
  });
});

describe('Cash at Pickup blocking loading overlay (order detail banner)', () => {
  it('shows the overlay after confirming and keeps it until the handler (mutation + refresh) settles', async () => {
    const handler = deferred();
    const onConfirmCashReceived = jest.fn(() => handler.promise);
    await wrap(
      <BusinessCashPickupBanner
        order={cashOrder}
        onConfirmCashReceived={onConfirmCashReceived}
        onOpenNoShow={jest.fn()}
      />
    );
    await fireEvent.press(screen.getByTestId('business-cash-received-cta'));
    const confirmBtn = await waitFor(() => screen.getByTestId('business-cash-received-confirm'));
    void fireEvent.press(confirmBtn);

    await waitFor(() => expect(screen.getByText(COMPLETING)).toBeTruthy());
    expect(screen.queryByTestId('business-cash-received-confirm')).toBeNull();
    expect(onConfirmCashReceived).toHaveBeenCalledTimes(1);

      handler.resolve();
    await waitFor(() => expect(screen.queryByText(COMPLETING)).toBeNull());
  });

  it('clears the overlay when the handler rejects', async () => {
    const handler = deferred();
    await wrap(
      <BusinessCashPickupBanner
        order={cashOrder}
        onConfirmCashReceived={() => handler.promise}
        onOpenNoShow={jest.fn()}
      />
    );
    await fireEvent.press(screen.getByTestId('business-cash-received-cta'));
    void fireEvent.press(await waitFor(() => screen.getByTestId('business-cash-received-confirm')));
    await waitFor(() => expect(screen.getByText(COMPLETING)).toBeTruthy());
      handler.reject(new Error('nope'));
      await handler.promise.catch(() => undefined);
    await waitFor(() => expect(screen.queryByText(COMPLETING)).toBeNull());
  });
});

describe('No-show blocking loading overlay', () => {
  beforeEach(() => {
    jest.spyOn(businessApi.pickupNoshow, 'preview').mockResolvedValue({
      canCancel: true,
      hours: 1,
      cancellationFee: 0,
      cancellationFeePercent: 0,
      merchantShare: 0,
      refundAmount: 0,
      currency: 'XAF',
      noshowPenalty: 'strike',
    } as never);
    jest.spyOn(businessApi.failedPickups, 'reasons').mockResolvedValue({
      reasons: [{ id: 'reason-1', reason: 'Client did not come' }],
    } as never);
  });
  afterEach(() => jest.restoreAllMocks());

  async function submitNoShow() {
    await fireEvent.press(await waitFor(() => screen.getByText('Client did not come')));
    const label = screen.queryByText('Cancel — client did not pick up');
    void fireEvent.press(label ?? screen.getByText('Mark No-Show'));
  }

  it('replaces the sheet with a blocking overlay until the no-show and the refresh finish', async () => {
    const mutation = deferred();
    const refresh = deferred();
    const cancel = jest
      .spyOn(businessApi.pickupNoshow, 'cancel')
      .mockReturnValue(mutation.promise as never);
    const onSuccess = jest.fn(() => refresh.promise);

    await wrap(
      <PickupNoshowSheet visible order={cashOrder} onDismiss={jest.fn()} onSuccess={onSuccess} />
    );
    await submitNoShow();

    await waitFor(() => expect(screen.getByText(RECORDING)).toBeTruthy());
    expect(screen.queryByText('Client pickup')).toBeNull();
    expect(cancel).toHaveBeenCalledTimes(1);

      mutation.resolve();
    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
    expect(screen.getByText(RECORDING)).toBeTruthy();

      refresh.resolve();
    await waitFor(() => expect(screen.queryByText(RECORDING)).toBeNull());
  });

  it('clears the overlay and brings the sheet back with the error when the no-show fails', async () => {
    const mutation = deferred();
    jest.spyOn(businessApi.pickupNoshow, 'cancel').mockReturnValue(mutation.promise as never);
    const onSuccess = jest.fn();

    await wrap(
      <PickupNoshowSheet visible order={cashOrder} onDismiss={jest.fn()} onSuccess={onSuccess} />
    );
    await submitNoShow();
    await waitFor(() => expect(screen.getByText(RECORDING)).toBeTruthy());

      mutation.reject(new Error('No-show failed'));
    await waitFor(() => expect(screen.queryByText(RECORDING)).toBeNull());
    await waitFor(() => expect(screen.getByText('No-show failed')).toBeTruthy());
    expect(onSuccess).not.toHaveBeenCalled();
  });
});

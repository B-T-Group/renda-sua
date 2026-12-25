jest.mock('expo-crypto', () => ({ digestStringAsync: jest.fn(), CryptoDigestAlgorithm: {} }));

import { StyleSheet } from 'react-native';
import { fireEvent, screen, within } from '@testing-library/react-native';
import { renderWithProviders } from '@/__tests__/test-utils';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { lightColors } from '@/theme/colors';
import type { BusinessOrder } from '@/types/business/orders';
import { BusinessOrderCompactRow, BusinessOrdersTableHeader } from './BusinessOrderCompactRow';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn() }),
}));
jest.mock('@/hooks/useIsStripeRail', () => ({ useIsStripeRail: () => ({ isStripeRail: false }) }));
jest.mock('@/services/apolloClient', () => ({
  getClient: () => ({ subscribe: () => ({ subscribe: () => ({ unsubscribe: jest.fn() }) }) }),
  terminateHasuraWebsocket: jest.fn(),
}));
jest.mock('@/hooks/business/useBusinessOrderActions', () => ({
  useBusinessOrderActions: () => ({
    actingId: null,
    snack: null,
    setSnack: jest.fn(),
    confirmOrder: jest.fn(),
    cancelOrder: jest.fn(),
    runImmediateAction: jest.fn(),
    requestPickupPayment: jest.fn(),
    markShipped: jest.fn(),
    updateTracking: jest.fn(),
    reconcileCash: jest.fn(),
    mode: 'owner',
  }),
}));

function order(partial: Partial<BusinessOrder> & { id: string }): BusinessOrder {
  return {
    order_number: 'RS-' + partial.id,
    current_status: 'pending',
    fulfillment_method: 'pickup',
    fulfillment_timing: 'scheduled',
    currency: 'CAD',
    pricing_version: 2,
    merchant_items_subtotal: 20,
    subtotal: 22.4,
    service_fee: 0.99,
    total_amount: 24.13,
    client_charged_total: 24.13,
    created_at: '2026-12-13T20:00:00Z',
    promised_fulfill_by: '2026-12-13T23:30:00Z',
    client: { user: { first_name: 'Marie', last_name: 'Tremblay' } },
    order_items: [
      { id: 'l1', item_name: 'Beef Baciole', quantity: 2, unit_price: 11.2, total_price: 22.4, merchant_unit_price: 10 },
      { id: 'l2', item_name: 'Fries', quantity: 1, unit_price: 1, total_price: 1 },
    ],
    ...partial,
  } as unknown as BusinessOrder;
}

function ui(o: BusinessOrder, layout: 'compact' | 'table' | 'wide', onPressDetails = jest.fn()) {
  return (
    <ThemeProvider>
      <BusinessOrderCompactRow order={o} layout={layout} onPressDetails={onPressDetails} />
    </ThemeProvider>
  );
}

const bg = (testID: string) => StyleSheet.flatten(screen.getByTestId(testID).props.style)?.backgroundColor;

describe('BusinessOrderCompactRow', () => {
  it('phone: shows order, client, items, status and the business price, never the service fee', async () => {
    await renderWithProviders(ui(order({ id: 'a1' }), 'compact'));
    expect(screen.getByText(/#RS-a1/)).toBeTruthy();
    expect(screen.getByText(/Marie Tremblay/)).toBeTruthy();
    expect(screen.getByText('2× Beef Baciole +1')).toBeTruthy();
    expect(screen.getByText(/^Waiting/)).toBeTruthy();
    expect(screen.getByTestId('order-row-amount-a1')).toBeTruthy();
    // The business price (20.00), not the client's total (24.13) or service fee (0.99).
    const amount = screen.getByTestId('order-row-amount-a1');
    const label = String(amount.props.accessibilityLabel ?? '');
    expect(label).toMatch(/20/);
    expect(label).not.toMatch(/24[.,]13|0[.,]99/);
    expect(screen.queryByText(/service fee/i)).toBeNull();
  });

  it('Accept is blue; Mark ready is gold, so a business can tell them apart at a glance', async () => {
    await renderWithProviders(
      <>
        {ui(order({ id: 'new', current_status: 'pending' }), 'compact')}
        {ui(order({ id: 'acc', current_status: 'confirmed' }), 'compact')}
      </>
    );
    expect(screen.getByText('Accept')).toBeTruthy();
    expect(screen.getByText('Mark ready')).toBeTruthy();
    expect(bg('order-row-new-main-confirm')).toBe(lightColors.primary.main);
    expect(bg('order-row-acc-main-completePreparation')).toBe(lightColors.accent.main);
    expect(bg('order-row-acc-main-completePreparation')).not.toBe(bg('order-row-new-main-confirm'));
  });

  it('phone and iPad portrait keep Decline for the details; only the wide table shows it next to Accept', async () => {
    await renderWithProviders(
      <>
        {ui(order({ id: 'p1' }), 'compact')}
        {ui(order({ id: 'p2' }), 'table')}
        {ui(order({ id: 'p3' }), 'wide')}
      </>
    );
    expect(screen.queryByTestId('order-row-p1-secondary-cancel')).toBeNull();
    expect(screen.queryByTestId('order-row-p2-secondary-cancel')).toBeNull();
    expect(screen.getByTestId('order-row-p3-secondary-cancel')).toBeTruthy();
    expect(screen.getAllByText('Accept')).toHaveLength(3);
    expect(screen.getByText('Decline')).toBeTruthy();
  });

  it('tablet rows show fulfilment and due time, and the wide table adds what you earn', async () => {
    await renderWithProviders(
      <>
        {ui(order({ id: 't1' }), 'table')}
        {ui(order({ id: 't2' }), 'wide')}
      </>
    );
    expect(screen.getAllByText('Pickup')).toHaveLength(2);
    expect(screen.getAllByText(/^Due/)).toHaveLength(2);
    expect(screen.queryByText(/service fee/i)).toBeNull();
  });

  it('tapping the row opens the order; tapping Mark ready does not', async () => {
    const onPressDetails = jest.fn();
    await renderWithProviders(ui(order({ id: 'o1', current_status: 'confirmed' }), 'compact', onPressDetails));
    await fireEvent.press(screen.getByTestId('order-row-open-o1'));
    expect(onPressDetails).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByTestId('order-row-o1-main-completePreparation'));
    expect(onPressDetails).toHaveBeenCalledTimes(1);
    // Mark ready asks first, in the shared confirm dialog.
    expect(screen.getByText('Mark ready for pickup?')).toBeTruthy();
  });

  it('a completed order shows its status and no action button', async () => {
    await renderWithProviders(ui(order({ id: 'c1', current_status: 'complete' }), 'compact'));
    expect(screen.getByText('Complete')).toBeTruthy();
    expect(screen.queryByTestId('order-row-c1-main-completePreparation')).toBeNull();
  });

  it('table header names the columns, with the amount as the business price', async () => {
    await renderWithProviders(
      <ThemeProvider>
        <BusinessOrdersTableHeader layout="table" />
      </ThemeProvider>
    );
    for (const label of ['Order / client', 'Items', 'When', 'Your price']) {
      expect(screen.getByText(label)).toBeTruthy();
    }
  });
  it('wide table: the Arrived pill sits under When, never in the narrow Order column', async () => {
    const arrived = order({
      id: 'w1',
      current_status: 'ready_for_pickup',
      eat_in: true,
      client_arrived_at: '2026-12-13T21:16:00Z',
    } as Partial<BusinessOrder> & { id: string });
    await renderWithProviders(ui(arrived, 'wide'));
    const badge = screen.getByTestId('order-arrived-badge');
    expect(within(screen.getByTestId('order-row-when-w1')).getByTestId('order-arrived-badge')).toBe(badge);
    expect(within(screen.getByTestId('order-row-order-w1')).queryByTestId('order-arrived-badge')).toBeNull();
    expect(screen.getByText(/^Arrived · /)).toBeTruthy();
    // The chips row and the pill can never grow past their cell.
    expect(StyleSheet.flatten(screen.getByTestId('order-glance-chips').props.style)?.maxWidth).toBe('100%');
    expect(StyleSheet.flatten(badge.props.style)?.maxWidth).toBe('100%');
  });

  it('phone and iPad portrait still show the Arrived pill on the row', async () => {
    const arrived = (id: string) =>
      order({
        id,
        current_status: 'ready_for_pickup',
        eat_in: true,
        client_arrived_at: '2026-12-13T21:16:00Z',
      } as Partial<BusinessOrder> & { id: string });
    await renderWithProviders(
      <>
        {ui(arrived('p1'), 'compact')}
        {ui(arrived('t1'), 'table')}
      </>
    );
    expect(screen.getAllByTestId('order-arrived-badge')).toHaveLength(2);
    expect(screen.getAllByText(/^Arrived · /)).toHaveLength(2);
  });
});

describe('BusinessOrderCompactRow: ready Cash at Pickup order', () => {
  const cash = (id: string) =>
    order({ id, current_status: 'ready_for_pickup', fulfillment_method: 'pickup', payment_method: 'cash_at_pickup' } as Partial<BusinessOrder> & { id: string });

  it.each(['compact', 'table', 'wide'] as const)('%s: shows Complete (cash received) and Mark No-Show stacked on the row', async (layout) => {
    await renderWithProviders(ui(cash('c1'), layout));
    const actions = screen.getByTestId('order-row-cash-actions-c1');
    expect(within(actions).getByText('Cash received — Complete order')).toBeTruthy();
    expect(within(actions).getByText('Mark No-Show')).toBeTruthy();
    expect(screen.queryByTestId('order-row-c1-main-completeCashPickup')).toBeNull();
  });

  it('phone: a normal ready pickup order keeps its existing inline action', async () => {
    await renderWithProviders(ui(order({ id: 'p9', current_status: 'ready_for_pickup', fulfillment_method: 'pickup' }), 'compact'));
    expect(screen.queryByTestId('order-row-cash-actions-p9')).toBeNull();
    expect(screen.getByTestId('order-row-p9-main-pickupFollowUp')).toBeTruthy();
  });
});

jest.mock('expo-crypto', () => ({ digestStringAsync: jest.fn(), CryptoDigestAlgorithm: {} }));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn() }),
}));
jest.mock('@/hooks/useIsStripeRail', () => ({ useIsStripeRail: () => ({ isStripeRail: false }) }));
jest.mock('@/services/apolloClient', () => ({
  getClient: () => ({ subscribe: () => ({ subscribe: () => ({ unsubscribe: jest.fn() }) }) }),
  terminateHasuraWebsocket: jest.fn(),
}));

jest.mock('@/stores/RootStore', () => ({
  useStore: () => ({ persona: { activeDelegation: null }, ftue: { convertNudge: jest.fn() } }),
}));
import { fireEvent, screen } from '@testing-library/react-native';
import { renderWithProviders } from '@/__tests__/test-utils';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { BusinessOrdersBlock } from './BusinessHomeBlocks';
import type { BusinessOrder } from '@/types/business/orders';

function order(partial: Partial<BusinessOrder> & { id: string }): BusinessOrder {
  return {
    order_number: partial.id.toUpperCase(),
    current_status: 'pending',
    fulfillment_method: 'delivery',
    currency: 'XAF',
    total_amount: 8500,
    created_at: '2026-12-04T10:00:00Z',
    order_items: [],
    ...partial,
  } as BusinessOrder;
}

function ui(orders: BusinessOrder[], handlers = {}) {
  return (
    <ThemeProvider>
      <BusinessOrdersBlock
        orders={orders}
        loading={false}
        onHandleOrders={jest.fn()}
        onOpenOrder={jest.fn()}
        onPressCta={jest.fn()}
        onDecline={jest.fn()}
        {...handlers}
      />
    </ThemeProvider>
  );
}

/** Tests have no layout pass: report the width the carousel would measure. */
async function layOut(width = 390) {
  await fireEvent(screen.getByTestId('home-needs-carousel'), 'layout', {
    nativeEvent: { layout: { width, height: 400, x: 0, y: 0 } },
  });
}

const withDetail = {
  order_items: [
    {
      id: 'l1',
      item_name: 'Pagne wax 6 yards',
      quantity: 2,
      unit_price: 4250,
      total_price: 8500,
      item: { item_images: [{ image_url: 'https://cdn.example/pagne.jpg', image_type: 'main', display_order: 1 }] },
    },
    { id: 'l2', item_name: 'Sandals', quantity: 1, unit_price: 1, total_price: 1 },
  ],
  delivery_address: { address_line_2: 'Bonanjo', city: 'Douala' },
  special_instructions: 'Call before you arrive',
} as Partial<BusinessOrder>;

describe('BusinessOrdersBlock on Home', () => {
  it('shows Needs you as cards with what is needed to decide, and In progress as plain rows', async () => {
    await renderWithProviders(
      ui([
        order({ id: 'p1', current_status: 'out_for_delivery', created_at: '2026-12-04T08:00:00Z' }),
        order({ id: 'n2', current_status: 'pending', created_at: '2026-12-04T11:00:00Z', ...withDetail }),
        order({ id: 'n1', current_status: 'refund_requested', created_at: '2026-12-04T09:00:00Z' }),
        order({ id: 'gone', current_status: 'refund_approved_full' }),
      ])
    );
    expect(screen.getByTestId('home-needs-carousel')).toBeTruthy();
    await layOut();
    expect(screen.getByText('Needs you')).toBeTruthy();
    expect(screen.getByText('In progress')).toBeTruthy();
    expect(screen.getByText('See all (3)')).toBeTruthy();
    expect(screen.getByTestId('home-needs-image-n2').props.source.uri).toBe('https://cdn.example/pagne.jpg');
    expect(screen.getByText('Pagne wax 6 yards')).toBeTruthy();
    expect(screen.getByText('Qty 2 · +1 more item')).toBeTruthy();
    expect(screen.getByText('Delivery · Bonanjo, Douala')).toBeTruthy();
    expect(screen.getByText('Call before you arrive')).toBeTruthy();
    expect(screen.getByTestId('home-order-decline-n2')).toBeTruthy();
    expect(screen.getByText('Accept')).toBeTruthy();
    expect(screen.queryByTestId('home-order-decline-n1')).toBeNull();
    expect(screen.getByText('Manage refund')).toBeTruthy();
    expect(screen.queryByTestId('home-order-cta-p1')).toBeNull();
    expect(screen.queryByTestId('home-needs-card-gone')).toBeNull();
  });

  it('puts the oldest Needs you card first', async () => {
    await renderWithProviders(
      ui([
        order({ id: 'n2', created_at: '2026-12-04T11:00:00Z' }),
        order({ id: 'n1', created_at: '2026-12-04T09:00:00Z' }),
      ])
    );
    await layOut();
    expect(screen.getAllByTestId(/^home-needs-card-/).map((n) => n.props.testID)).toEqual([
      'home-needs-card-n1',
      'home-needs-card-n2',
    ]);
  });

  it('runs Accept and Decline from the card and opens the order from its body', async () => {
    const onPressCta = jest.fn();
    const onDecline = jest.fn();
    const onOpenOrder = jest.fn();
    await renderWithProviders(ui([order({ id: 'n1' })], { onPressCta, onDecline, onOpenOrder }));
    await layOut();
    await fireEvent.press(screen.getByTestId('home-order-cta-n1'));
    expect(onPressCta).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByTestId('home-order-decline-n1'));
    expect(onDecline).toHaveBeenCalledWith(expect.objectContaining({ id: 'n1' }));
    await fireEvent.press(screen.getByTestId('home-order-open-n1'));
    expect(onOpenOrder).toHaveBeenCalledTimes(1);
  });

  it('uses Pickup follow-up, not Hand over, on a ready pickup order', async () => {
    const onPressCta = jest.fn();
    await renderWithProviders(
      ui([order({ id: 'rp', current_status: 'ready_for_pickup', fulfillment_method: 'pickup' })], { onPressCta })
    );
    await layOut();
    expect(screen.getByText('Pickup follow-up')).toBeTruthy();
    expect(screen.queryByText('Hand over')).toBeNull();
    await fireEvent.press(screen.getByTestId('home-order-cta-rp'));
    expect(onPressCta).toHaveBeenCalledWith(expect.objectContaining({ id: 'rp' }), expect.anything());
  });

  it('opens the orders list from See all', async () => {
    const onHandleOrders = jest.fn();
    await renderWithProviders(ui([order({ id: 'n1' })], { onHandleOrders }));
    await fireEvent.press(screen.getByTestId('home-orders-handle'));
    expect(onHandleOrders).toHaveBeenCalled();
  });

  it('shows the empty state with no live orders', async () => {
    await renderWithProviders(ui([order({ id: 'x', current_status: 'complete' })]));
    expect(screen.getByTestId('home-orders-empty')).toBeTruthy();
  });
});

describe('BusinessOrdersBlock: ready Cash at Pickup card', () => {
  const cashReady = () =>
    order({
      id: 'cash1',
      current_status: 'ready_for_pickup',
      fulfillment_method: 'pickup',
      payment_method: 'cash_at_pickup',
    } as Partial<BusinessOrder> & { id: string });

  it('shows Cash received — Complete order and Mark No-Show instead of Pickup follow-up', async () => {
    await renderWithProviders(ui([cashReady()]));
    await layOut();
    expect(screen.getByTestId('home-order-cash-actions-cash1')).toBeTruthy();
    expect(screen.getByText('Cash received — Complete order')).toBeTruthy();
    expect(screen.getByText('Mark No-Show')).toBeTruthy();
    expect(screen.queryByText('Pickup follow-up')).toBeNull();
    expect(screen.queryByTestId('home-order-cta-cash1')).toBeNull();
  });

  it('opens the cash confirmation from Complete', async () => {
    await renderWithProviders(ui([cashReady()]));
    await layOut();
    await fireEvent.press(screen.getByText('Cash received — Complete order'));
    expect(await screen.findByText('Confirm cash received')).toBeTruthy();
  });

  it('opens the no-show sheet from Mark No-Show', async () => {
    await renderWithProviders(ui([cashReady()]));
    await layOut();
    await fireEvent.press(screen.getByText('Mark No-Show'));
    expect(await screen.findByText('Client pickup')).toBeTruthy();
    expect(screen.queryByText('Confirm cash received')).toBeNull();
  });

  it('still opens the order when the card body is tapped', async () => {
    const onOpenOrder = jest.fn();
    await renderWithProviders(ui([cashReady()], { onOpenOrder }));
    await layOut();
    await fireEvent.press(screen.getByTestId('home-order-open-cash1'));
    expect(onOpenOrder).toHaveBeenCalledTimes(1);
  });

  it('keeps Pickup follow-up on a normal (non-cash) ready pickup order', async () => {
    await renderWithProviders(
      ui([order({ id: 'rp2', current_status: 'ready_for_pickup', fulfillment_method: 'pickup' })])
    );
    await layOut();
    expect(screen.getByTestId('home-order-cta-rp2')).toBeTruthy();
    expect(screen.getByText('Pickup follow-up')).toBeTruthy();
    expect(screen.queryByTestId('home-order-cash-actions-rp2')).toBeNull();
    expect(screen.queryByText('Cash received — Complete order')).toBeNull();
  });
});

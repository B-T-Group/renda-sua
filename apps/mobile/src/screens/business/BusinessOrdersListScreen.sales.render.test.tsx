jest.mock('expo-crypto', () => ({ digestStringAsync: jest.fn(), CryptoDigestAlgorithm: {} }));

import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { observable, runInAction } from 'mobx';
import { renderWithProviders } from '@/__tests__/test-utils';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { DelegateOrdersApiProvider } from '@/contexts/OrdersApiContext';
import { businessApi } from '@/services/businessApi';
import { delegateApi } from '@/services/delegateApi';
import type { BusinessSalesResponse } from '@/types/business/orderSales';
import { BusinessOrdersListView } from './BusinessOrdersListScreen';
import { BusinessTodayBlock } from '@/components/business/home/BusinessHomeBlocks';

const mockRoute: { name: string; params?: Record<string, unknown> } = { name: 'BusinessOrders', params: undefined };

afterEach(() => {
  mockRoute.name = 'BusinessOrders';
});
const mockLegacyList = jest.fn();
const mockLegacyRefresh = jest.fn(async () => undefined);

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useRoute: () => mockRoute,
  useNavigation: () => ({ navigate: jest.fn(), setParams: jest.fn() }),
  useIsFocused: () => true,
  // LocationOrdersAvailability (store pause) refreshes on focus.
  useFocusEffect: (effect: () => void | (() => void)) => {
    jest.requireActual<typeof import('react')>('react').useEffect(effect, [effect]);
  },
}));
// The screen reads the active delegation from RootStore; loading the real store pulls
// native Expo modules (local authentication, location) that crash the render suite.
// Plain observable stand-in for IncomingOrderStore's live signals.
const mockLiveSignals = observable({ liveRevision: 0, ordersRefreshEpoch: 0 });
jest.mock('@/stores/RootStore', () => ({
  useStore: () => ({ persona: { activeDelegation: null }, incomingOrder: mockLiveSignals }),
}));
jest.mock('@/hooks/useMainTabContentBottomPadding', () => ({ useMainTabContentBottomPadding: () => 96 }));
jest.mock('@/components/business/locations/LocationOrdersAvailability', () => ({
  LocationOrdersAvailability: () => null,
}));
jest.mock('@/hooks/business/useBusinessOrdersLocationScope', () => ({
  useBusinessOrdersLocationScope: () => ({
    locationId: undefined,
    locationName: undefined,
    locations: [],
    showPicker: false,
    showLocationOnRow: true,
    pauseAllLocations: true,
    pauseLocationId: undefined,
    pauseLocationName: undefined,
    selectLocation: jest.fn(),
  }),
}));
jest.mock('@/components/business/BusinessOrderRowActions', () => ({ BusinessOrderRowActions: () => null }));
jest.mock('@/hooks/useIsStripeRail', () => ({
  useIsStripeRail: () => ({ isStripeRail: false, isKnownMobileMoneyRail: false }),
}));
jest.mock('@/hooks/business/useBusinessOrdersScreen', () => ({
  useBusinessOrdersScreen: (opts: unknown) => {
    mockLegacyList(opts);
    return {
      feeds: {
        active: { orders: [], summary: null, loading: false, error: null },
        cash: null,
      },
      sections: null,
      search: null,
      refresh: mockLegacyRefresh,
      onOrderMutated: jest.fn(),
    };
  },
}));

function sales(period: BusinessSalesResponse['period'], over: Partial<BusinessSalesResponse> = {}): BusinessSalesResponse {
  return {
    success: true,
    period,
    status: 'all',
    timezone: 'Africa/Douala',
    windowStart: '2026-12-22T00:00:00Z',
    windowEnd: '2026-12-23T00:00:00Z',
    locationId: null,
    currency: 'XAF',
    summary: { orderCount: 2, totalItemsSold: 5, merchantRevenue: 12000, itemTaxTotal: 0 },
    orders: [
      {
        id: 'o1',
        orderNumber: 'RS-1',
        createdAt: '2026-12-22T10:00:00Z',
        currentStatus: 'complete',
        currency: 'XAF',
        businessLocationId: null,
        businessLocationName: null,
        clientName: 'Awa Ngo',
        fulfillmentMethod: 'pickup',
        fulfillmentTiming: 'asap',
        paymentTiming: 'pay_now',
        paymentStatus: 'paid',
        paymentMethod: null,
        reconciliationStatus: null,
        eatIn: false,
        tableLabel: null,
        isCookedFoodPickup: false,
        pricingVersion: 2,
        merchantAmount: 7000,
        itemTaxAmount: 0,
        itemCount: 3,
        items: [
          { id: 'l1', itemId: 'i1', itemVariantId: null, itemName: 'Riz', variantName: null, quantity: 3, thumbnailUrl: null },
        ],
      },
    ],
    items: [
      {
        itemId: 'i1',
        itemVariantId: null,
        itemName: 'Riz',
        variantName: 'Grand',
        thumbnailUrl: null,
        quantitySold: 3,
        orderCount: 1,
        merchantRevenue: 7000,
        currency: 'XAF',
      },
      {
        itemId: 'i2',
        itemVariantId: null,
        itemName: 'Jus',
        variantName: null,
        thumbnailUrl: null,
        quantitySold: 2,
        orderCount: 2,
        merchantRevenue: 5000,
        currency: 'XAF',
      },
    ],
    ...over,
  };
}

const ownerSales = jest.spyOn(businessApi.orders, 'sales');
const delegateSales = jest.spyOn(delegateApi.orders, 'sales');
const ownerList = jest.spyOn(businessApi.orders, 'list');

beforeEach(() => {
  mockRoute.params = undefined;
  mockLegacyList.mockClear();
  ownerSales.mockReset();
  delegateSales.mockReset();
  ownerSales.mockImplementation(async (q) => sales(q.period));
  delegateSales.mockImplementation(async (q) => sales(q.period));
});

async function renderScreen(delegate = false, onOpenOrder = jest.fn()) {
  const view = (
    <ThemeProvider>
      {delegate ? (
        <DelegateOrdersApiProvider>
          <BusinessOrdersListView onOpenOrder={onOpenOrder} />
        </DelegateOrdersApiProvider>
      ) : (
        <BusinessOrdersListView hero onOpenOrder={onOpenOrder} />
      )}
    </ThemeProvider>
  );
  const result = await renderWithProviders(view);
  return { ...result, onOpenOrder };
}

describe('Business Orders: periods and sales by item', () => {
  describe('bottom padding above the docked tab bar', () => {
    function listPadding(testID?: string): unknown {
      const list = screen.getByTestId(testID ?? 'business-orders-live-list');
      const flat = StyleSheet.flatten(list.props.contentContainerStyle) as { paddingBottom?: number };
      return flat.paddingBottom;
    }

    it('Orders tab reserves the tab bar height so the list is not covered', async () => {
      mockRoute.name = 'BusinessOrders';
      await renderScreen();
      expect(listPadding()).toBe(96);
    });

    it('Orders tab reserves the tab bar height on the period list too', async () => {
      mockRoute.name = 'BusinessOrders';
      mockRoute.params = { initialPeriod: 'today', initialView: 'orders', salesNavAt: 1 };
      await renderScreen();
      await waitFor(() => expect(screen.getByTestId('orders-period-list')).toBeTruthy());
      expect(listPadding('orders-period-list')).toBe(96);
    });

    it('delegate Orders tab keeps its own wrapper spacing (no tab-bar padding inside the list)', async () => {
      mockRoute.name = 'DelegateOrders';
      await renderScreen(true);
      expect(listPadding()).toBe(24);
    });
  });

  it('All + Orders shows the existing list and never calls GET /orders/sales', async () => {
    await renderScreen();
    expect(screen.getByTestId('orders-surface-live')).toBeTruthy();
    expect(screen.getByTestId('orders-search-toggle')).toBeTruthy();
    expect(screen.getByPlaceholderText('Search orders')).toBeTruthy();
    expect(mockLegacyList).toHaveBeenCalled();
    expect(ownerSales).not.toHaveBeenCalled();
    expect(screen.queryByTestId('orders-period-today')).toBeNull();
  });

  it('Today loads sales once; toggling Orders | By item reuses it without another call', async () => {
    await renderScreen();
    await act(async () => {
      await fireEvent.press(screen.getByTestId('orders-surface-sales'));
    });
    await waitFor(() => expect(screen.getByTestId('orders-period-list')).toBeTruthy());
    expect(ownerSales).toHaveBeenCalledTimes(1);
    expect(ownerSales).toHaveBeenCalledWith({ period: 'today', locationId: undefined });
    expect(screen.getByText('#RS-1')).toBeTruthy();
    // The paginated list is unmounted while a period is shown.
    const legacyCalls = mockLegacyList.mock.calls.length;

    await act(async () => {
      await fireEvent.press(screen.getByTestId('orders-sales-view-items'));
    });
    await waitFor(() => expect(screen.getByTestId('orders-sales-items-list')).toBeTruthy());
    expect(screen.getByText('Riz')).toBeTruthy();
    expect(screen.getByText('Grand')).toBeTruthy();
    expect(screen.getByText('3 sold · 1 order')).toBeTruthy();
    expect(screen.getByText('2 sold · 2 orders')).toBeTruthy();
    expect(screen.getByTestId('sales-item-thumb-placeholder-0')).toBeTruthy();

    await act(async () => {
      await fireEvent.press(screen.getByTestId('orders-sales-view-orders'));
    });
    await waitFor(() => expect(screen.getByTestId('orders-period-list')).toBeTruthy());
    expect(ownerSales).toHaveBeenCalledTimes(1);
    expect(mockLegacyList.mock.calls.length).toBe(legacyCalls);
    expect(ownerList).not.toHaveBeenCalled();
  });

  it('switching to By item while on All moves to Today and loads it', async () => {
    await renderScreen();
    await act(async () => {
      await fireEvent.press(screen.getByTestId('orders-surface-sales'));
    });
    await act(async () => {
      await fireEvent.press(screen.getByTestId('orders-sales-view-items'));
    });
    await waitFor(() => expect(ownerSales).toHaveBeenCalledTimes(1));
    expect(ownerSales).toHaveBeenCalledWith({ period: 'today', locationId: undefined });
    expect(screen.queryByTestId('orders-period-all')).toBeNull();
    expect(screen.getByTestId('orders-period-30d')).toBeTruthy();
  });

  it('period switching fetches each period once', async () => {
    await renderScreen();
    await act(async () => {
      await fireEvent.press(screen.getByTestId('orders-surface-sales'));
    });
    for (const p of ['yesterday', '7d', 'yesterday']) {
      await act(async () => {
        await fireEvent.press(screen.getByTestId('orders-period-' + p));
      });
      await waitFor(() => expect(screen.getByTestId('orders-period-list')).toBeTruthy());
    }
    expect(ownerSales).toHaveBeenCalledTimes(3);
  });

  it('summary strip shows the business revenue and item tax apart, never the service fee', async () => {
    ownerSales.mockImplementation(async (q) =>
      sales(q.period, { summary: { orderCount: 2, totalItemsSold: 5, merchantRevenue: 12000, itemTaxTotal: 2310 } })
    );
    await renderScreen();
    await act(async () => {
      await fireEvent.press(screen.getByTestId('orders-surface-sales'));
    });
    await waitFor(() => expect(screen.getByTestId('orders-sales-summary')).toBeTruthy());
    const revenue = screen.getByTestId('orders-sales-summary-revenue');
    expect(revenue).toHaveTextContent(/12[,.\s\u00a0\u202f]?000/);
    expect(screen.getByTestId('orders-sales-summary-tax')).toHaveTextContent(/Item taxes/);
    expect(screen.queryByText(/service fee/i)).toBeNull();
    expect(screen.queryByText(/commission/i)).toBeNull();
    expect(screen.queryByText(/delivery fee/i)).toBeNull();
  });

  it('hides the item tax note when item tax is 0', async () => {
    await renderScreen();
    await act(async () => {
      await fireEvent.press(screen.getByTestId('orders-surface-sales'));
    });
    await waitFor(() => expect(screen.getByTestId('orders-sales-summary')).toBeTruthy());
    expect(screen.queryByTestId('orders-sales-summary-tax')).toBeNull();
  });

  it('shows clean empty states for orders and items', async () => {
    ownerSales.mockImplementation(async (q) =>
      sales(q.period, {
        summary: { orderCount: 0, totalItemsSold: 0, merchantRevenue: 0, itemTaxTotal: 0 },
        orders: [],
        items: [],
      })
    );
    await renderScreen();
    await act(async () => {
      await fireEvent.press(screen.getByTestId('orders-surface-sales'));
    });
    await waitFor(() => expect(screen.getByText('No orders in this period.')).toBeTruthy());
    await act(async () => {
      await fireEvent.press(screen.getByTestId('orders-sales-view-items'));
    });
    await waitFor(() => expect(screen.getByText('No items sold in this period.')).toBeTruthy());
  });

  it('opens the order detail from a period order row', async () => {
    const { onOpenOrder } = await renderScreen();
    await act(async () => {
      await fireEvent.press(screen.getByTestId('orders-surface-sales'));
    });
    await waitFor(() => expect(screen.getByTestId('order-row-open-o1')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('order-row-open-o1'));
    expect(onOpenOrder).toHaveBeenCalledWith('o1');
  });

  it('delegate uses GET /delegate/orders/sales', async () => {
    await renderScreen(true);
    await act(async () => {
      await fireEvent.press(screen.getByTestId('orders-surface-sales'));
    });
    await waitFor(() => expect(delegateSales).toHaveBeenCalledTimes(1));
    expect(ownerSales).not.toHaveBeenCalled();
  });

  it('Home tap-through opens Today + By item, and a new tap applies again on a mounted screen', async () => {
    mockRoute.params = { initialPeriod: 'today', initialView: 'items', salesNavAt: 1 };
    const { rerender } = await renderScreen();
    await waitFor(() => expect(screen.getByTestId('orders-sales-items-list')).toBeTruthy());
    expect(ownerSales).toHaveBeenCalledWith({ period: 'today', locationId: undefined });

    await act(async () => {
      await fireEvent.press(screen.getByTestId('orders-surface-live'));
    });
    expect(screen.queryByTestId('orders-period-list')).toBeNull();

    mockRoute.params = { initialPeriod: 'today', initialView: 'orders', salesNavAt: 2 };
    await rerender(
      <ThemeProvider>
        <BusinessOrdersListView hero onOpenOrder={jest.fn()} />
      </ThemeProvider>
    );
    await waitFor(() => expect(screen.getByTestId('orders-period-list')).toBeTruthy());
    expect(ownerSales).toHaveBeenCalledTimes(1);
  });
});

describe('Business Orders: search bar fits the screen', () => {
  // SearchInput sets width: '100%'; combined with horizontal margins the bar
  // overflowed the right edge. The resolved style must not mix the two.
  function searchContainerStyle() {
    const input = screen.getByPlaceholderText('Search orders');
    const flat = StyleSheet.flatten(input.parent?.props.style) as Record<string, unknown>;
    return flat;
  }
  function expectFitsWidth(style: Record<string, unknown>) {
    expect(style.width).not.toBe('100%');
  }

  it('All + Orders (owner)', async () => {
    await renderScreen();
    expectFitsWidth(searchContainerStyle());
  });

  it('Today + Orders (owner)', async () => {
    await renderScreen();
    await act(async () => {
      await fireEvent.press(screen.getByTestId('orders-surface-sales'));
    });
    await waitFor(() => expect(screen.getByTestId('orders-period-list')).toBeTruthy());
    expectFitsWidth(searchContainerStyle());
  });

  it('delegate Orders, All and Today', async () => {
    await renderScreen(true);
    expectFitsWidth(searchContainerStyle());
    await act(async () => {
      await fireEvent.press(screen.getByTestId('orders-surface-sales'));
    });
    await waitFor(() => expect(screen.getByTestId('orders-period-list')).toBeTruthy());
    expectFitsWidth(searchContainerStyle());
  });
});

describe('Business Orders: period and By item views follow live order updates', () => {
  const ownerSales = jest.spyOn(businessApi.orders, 'sales');
  const delegateSalesLive = jest.spyOn(delegateApi.orders, 'sales');

  beforeEach(() => {
    ownerSales.mockReset();
    ownerSales.mockImplementation(async (q) => sales(q.period));
    delegateSalesLive.mockReset();
    delegateSalesLive.mockImplementation(async (q) => sales(q.period));
  });

  async function openToday(delegate: boolean) {
    await renderScreen(delegate);
    await act(async () => {
      await fireEvent.press(screen.getByTestId('orders-surface-sales'));
    });
    await waitFor(() =>
      expect(delegate ? delegateSalesLive : ownerSales).toHaveBeenCalledTimes(1)
    );
  }

  it.each([false, true])('refreshes the shown period once per live event (delegate=%s)', async (delegate) => {
    const spy = delegate ? delegateSalesLive : ownerSales;
    await openToday(delegate);
    await act(async () => {
      runInAction(() => {
        mockLiveSignals.liveRevision += 1;
      });
    });
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(2));
    await act(async () => {
      runInAction(() => {
        mockLiveSignals.ordersRefreshEpoch += 1;
      });
    });
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(3));
  });

  it('does not load sales from live events while All + Orders is shown', async () => {
    await renderScreen();
    await act(async () => {
      runInAction(() => {
        mockLiveSignals.liveRevision += 1;
      });
    });
    expect(ownerSales).not.toHaveBeenCalled();
  });
});

describe('Home stats card', () => {
  const aggregates = {
    salesToday: 12,
    ordersToday: 1,
    salesLast7d: 340.5,
    ordersLast7d: 9,
    productViewsToday: 4,
    productViews7d: 86,
    totalProductViews: 500,
    totalItemLikes: 20,
    itemLikesToday: 1,
    itemLikesLast7d: 6,
  } as any;

  it('defaults to 7 days, switches to today, and passes the range to sales and orders', async () => {
    const onPress = jest.fn();
    const onPressSales = jest.fn();
    const onPressOrders = jest.fn();
    const onPressLikes = jest.fn();
    await renderWithProviders(
      <ThemeProvider>
        <BusinessTodayBlock
          aggregates={aggregates}
          currency="CAD"
          loading={false}
          onPress={onPress}
          onPressSales={onPressSales}
          onPressOrders={onPressOrders}
          onPressViews={onPress}
          onPressLikes={onPressLikes}
        />
      </ThemeProvider>
    );
    expect(screen.getByTestId('home-today-orders')).toHaveTextContent(/9/);
    expect(screen.getByTestId('home-today-views')).toHaveTextContent(/86/);
    expect(screen.getByTestId('home-today-likes')).toHaveTextContent(/6/);
    await fireEvent.press(screen.getByTestId('home-today-sales'));
    expect(onPressSales).toHaveBeenCalledWith('7d');

    await fireEvent.press(screen.getByTestId('home-stats-range-today'));

    expect(screen.getByTestId('home-today-orders')).toHaveTextContent(/1/);
    expect(screen.getByTestId('home-today-views')).toHaveTextContent(/4/);
    expect(screen.getByTestId('home-today-likes')).toHaveTextContent(/1/);
    await fireEvent.press(screen.getByTestId('home-today-orders'));
    expect(onPressOrders).toHaveBeenCalledWith('today');
    await fireEvent.press(screen.getByTestId('home-today-views'));
    expect(onPress).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByTestId('home-today-likes'));
    expect(onPressLikes).toHaveBeenCalledTimes(1);
  });
});



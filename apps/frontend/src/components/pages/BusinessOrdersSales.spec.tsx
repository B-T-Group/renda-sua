import { ThemeProvider } from '@mui/material/styles';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import i18n from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import en from '../../../public/locales/en.json';
import fr from '../../../public/locales/fr.json';
import { theme } from '../../theme/theme';
import { DELEGATE_ACTIVE_FILTER } from '../../hooks/useDelegateOrders';
import OrdersPage from './OrdersPage';
import DelegateOrdersPage from './DelegateOrdersPage';
import BusinessAnalyticsPage from './BusinessAnalyticsPage';

type Call = { url: string; params?: Record<string, string> };
const mockCalls: Call[] = [];
const mockProfile: { current: Record<string, unknown> } = { current: {} };
const mockSalesResponse = {
  success: true,
  period: 'today',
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
      orderNumber: 'RS-1001',
      createdAt: '2026-12-22T09:00:00Z',
      currentStatus: 'preparing',
      currency: 'XAF',
      businessLocationId: 'loc1',
      businessLocationName: 'Akwa',
      clientName: 'Awa',
      fulfillmentMethod: 'delivery',
      eatIn: false,
      tableLabel: null,
      isCookedFoodPickup: false,
      merchantAmount: 7000,
      itemTaxAmount: 0,
      itemCount: 3,
      items: [{ id: 'l1', itemId: 'i1', itemVariantId: null, itemName: 'Rice', variantName: null, quantity: 3, thumbnailUrl: null }],
      // Must never be shown to the business even if present.
      serviceFee: 999,
      totalAmount: 88888,
    },
    {
      id: 'o2',
      orderNumber: 'RS-1002',
      createdAt: '2026-12-22T10:00:00Z',
      currentStatus: 'delivered',
      currency: 'XAF',
      businessLocationId: 'loc1',
      businessLocationName: 'Akwa',
      clientName: 'Jean',
      fulfillmentMethod: 'pickup',
      eatIn: false,
      tableLabel: null,
      isCookedFoodPickup: true,
      merchantAmount: 5000,
      itemTaxAmount: 0,
      itemCount: 2,
      items: [],
    },
  ],
  items: [
    { itemId: 'i1', itemVariantId: null, itemName: 'Rice', variantName: null, thumbnailUrl: null, quantitySold: 3, orderCount: 1, merchantRevenue: 7000, currency: 'XAF' },
    { itemId: 'i2', itemVariantId: 'v1', itemName: 'Juice', variantName: 'Large', thumbnailUrl: null, quantitySold: 2, orderCount: 2, merchantRevenue: 5000, currency: 'XAF' },
  ],
};
let mockAnalytics: Record<string, unknown> = {};
let mockSalesOverride: typeof mockSalesResponse | null = null;

const mockGet = jest.fn(async (url: string, config?: { params?: Record<string, string> }) => {
  mockCalls.push({ url, params: config?.params });
  if (url === '/orders/sales' || url === '/delegate/orders/sales') {
    return { data: { ...(mockSalesOverride ?? mockSalesResponse), period: config?.params?.period ?? 'today' } };
  }
  if (url === '/analytics/business') return { data: mockAnalytics };
  if (url.startsWith('/delegate/orders')) return { data: { success: true, orders: [] } };
  if (url.startsWith('/orders')) return { data: { success: true, orders: [] } };
  return { data: {} };
});
const mockApiClient = { get: mockGet };

jest.mock('../../hooks/useApiClient', () => ({
  useApiClient: () => mockApiClient,
}));
jest.mock('../../contexts/UserProfileContext', () => ({
  useUserProfileContext: () => mockProfile.current,
}));
jest.mock('../../hooks/useBusinessLocations', () => ({
  useBusinessLocations: () => ({ locations: [{ id: 'loc1', name: 'Akwa' }] }),
}));
jest.mock('../../hooks/useBusinessOrdersLive', () => ({
  useBusinessOrdersLiveRevision: () => 0,
}));
jest.mock('../orders/PersonaOrderCard', () => ({
  __esModule: true,
  default: ({ order }: { order: { id: string } }) => <div data-testid="persona-card">{order.id}</div>,
}));
jest.mock('../orders/OrdersGroupedList', () => ({
  __esModule: true,
  default: () => <div data-testid="grouped-list" />,
}));
jest.mock('../business/food/CookedFoodStartCookingStrip', () => ({
  CookedFoodStartCookingStrip: () => null,
}));
jest.mock('../common/AddressAlert', () => ({ __esModule: true, default: () => null }));
jest.mock('../seo/SEOHead', () => ({ __esModule: true, default: () => null }));

const businessProfile = {
  profile: { id: 'u1', user_type_id: 'business', currency: 'XAF', business: { id: 'b1' } },
  userType: 'business',
  loading: false,
  isDelegationContext: false,
  activeDelegation: null,
};
const clientProfile = {
  profile: { id: 'u2', user_type_id: 'client', currency: 'XAF' },
  userType: 'client',
  loading: false,
  isDelegationContext: false,
  activeDelegation: null,
};
const delegateProfile = {
  profile: { id: 'u3', user_type_id: 'client', currency: 'XAF' },
  userType: 'client',
  loading: false,
  isDelegationContext: true,
  activeDelegation: {
    locationName: 'Akwa',
    businessName: 'Boutique',
    permissions: ['delegation.orders.read'],
  },
};

let currentSearch = '';
const LocationProbe = () => {
  currentSearch = useLocation().search;
  return null;
};

async function setupI18n(lng: 'en' | 'fr' = 'en') {
  if (!i18n.isInitialized) {
    await i18n.use(initReactI18next).init({
      lng,
      fallbackLng: 'en',
      resources: { en: { translation: en }, fr: { translation: fr } },
      interpolation: { escapeValue: false },
    });
  } else {
    await i18n.changeLanguage(lng);
  }
}

function renderAt(path: string, element: React.ReactElement, route = '/orders') {
  return render(
    <I18nextProvider i18n={i18n}>
      <ThemeProvider theme={theme}>
        <MemoryRouter initialEntries={[path]}>
          <LocationProbe />
          <Routes>
            <Route path={route} element={element} />
            <Route path="*" element={<div data-testid="other-route" />} />
          </Routes>
        </MemoryRouter>
      </ThemeProvider>
    </I18nextProvider>
  );
}

const salesCalls = () => mockCalls.filter((c) => c.url.endsWith('/orders/sales'));
const listCalls = () =>
  mockCalls.filter((c) => c.url === '/orders' || c.url === '/delegate/orders');

beforeAll(() => setupI18n('en'));
beforeEach(() => {
  mockCalls.length = 0;
  mockSalesOverride = null;
  mockGet.mockClear();
  mockProfile.current = businessProfile;
});
afterEach(() => cleanup());

describe('Business Orders: period and By item views', () => {
  it('All + Orders keeps the existing list (GET /orders) and never calls /orders/sales', async () => {
    renderAt('/orders', <OrdersPage />);
    await waitFor(() => expect(listCalls().length).toBe(1));
    expect(screen.getByTestId('business-sales-controls')).toBeInTheDocument();
    expect(salesCalls()).toHaveLength(0);
    // Orders view offers Today, Yesterday, 7 days, All (no 30 days).
    expect(screen.getByTestId('business-sales-period-all')).toBeInTheDocument();
    expect(screen.queryByTestId('business-sales-period-30d')).toBeNull();
  });

  it('?period=today loads /orders/sales only, shows merchant totals and links to details', async () => {
    renderAt('/orders?period=today&view=orders', <OrdersPage />);
    await screen.findByTestId('business-sales-summary');
    expect(salesCalls()).toEqual([
      { url: '/orders/sales', params: { period: 'today', status: 'all' } },
    ]);
    expect(listCalls()).toHaveLength(0);
    const summary = screen.getByTestId('business-sales-summary');
    expect(screen.getByTestId('business-sales-summary-orders').textContent).toContain('2');
    expect(screen.getByTestId('business-sales-summary-items').textContent).toContain('5');
    expect(screen.getByTestId('business-sales-summary-revenue').textContent).toContain('12,000');
    expect(screen.queryByTestId('business-sales-summary-tax')).toBeNull();
    expect(summary.textContent).not.toMatch(/service fee|commission|delivery fee/i);
    const rows = screen.getAllByTestId('business-sales-order');
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain('RS-1001');
    expect(rows[0].textContent).toContain('7,000');
    expect(document.body.textContent).not.toContain('88,888');
    expect(document.body.textContent).not.toContain('999');
    fireEvent.click(rows[0].querySelector('[aria-label="View Details"]') as Element);
    await screen.findByTestId('other-route');
  });

  it('shows item tax separately only when itemTaxTotal > 0', async () => {
    mockSalesOverride = {
      ...mockSalesResponse,
      currency: 'CAD',
      summary: { ...mockSalesResponse.summary, itemTaxTotal: 3.5 },
    };
    renderAt('/orders?period=today', <OrdersPage />);
    const tax = await screen.findByTestId('business-sales-summary-tax');
    expect(tax.textContent).toContain('3.50');
    expect(tax.textContent).toContain('CAD');
  });

  it('passes the owner location filter to /orders/sales', async () => {
    renderAt('/orders?period=yesterday&location=loc1', <OrdersPage />);
    await screen.findByTestId('business-sales-summary');
    expect(salesCalls()).toEqual([
      { url: '/orders/sales', params: { period: 'yesterday', status: 'all', location: 'loc1' } },
    ]);
    expect(screen.getByTestId('orders-location-filter')).toBeInTheDocument();
  });

  it('status filter requests the matching status once', async () => {
    renderAt('/orders?period=7d', <OrdersPage />);
    await screen.findByTestId('business-sales-summary');
    fireEvent.click(screen.getByTestId('business-sales-status-completed'));
    await waitFor(() => expect(salesCalls()).toHaveLength(2));
    expect(salesCalls()[1].params).toEqual({ period: '7d', status: 'completed' });
    expect(currentSearch).toContain('status=completed');
  });

  it('toggling Orders | By item for the same period/status/location makes no duplicate request', async () => {
    renderAt('/orders?period=today&view=orders', <OrdersPage />);
    await screen.findByTestId('business-sales-orders');
    fireEvent.click(screen.getByTestId('business-sales-view-items'));
    await screen.findByTestId('business-sales-items');
    expect(currentSearch).toContain('view=items');
    const items = screen.getAllByTestId('business-sales-items')[0].querySelectorAll('tbody tr');
    expect(items).toHaveLength(2);
    expect(items[0].textContent).toContain('Rice');
    expect(items[1].textContent).toContain('Large');
    fireEvent.click(screen.getByTestId('business-sales-view-orders'));
    await screen.findByTestId('business-sales-orders');
    fireEvent.click(screen.getByTestId('business-sales-period-yesterday'));
    await waitFor(() => expect(salesCalls()).toHaveLength(2));
    fireEvent.click(screen.getByTestId('business-sales-period-today'));
    await screen.findByTestId('business-sales-orders');
    expect(salesCalls()).toHaveLength(2);
    expect(listCalls()).toHaveLength(0);
  });

  it('switching to By item from All defaults to Today and offers 30 days', async () => {
    renderAt('/orders', <OrdersPage />);
    await waitFor(() => expect(listCalls().length).toBe(1));
    fireEvent.click(screen.getByTestId('business-sales-view-items'));
    await screen.findByTestId('business-sales-items');
    expect(currentSearch).toContain('period=today');
    expect(currentSearch).toContain('view=items');
    expect(screen.getByTestId('business-sales-period-30d')).toBeInTheDocument();
    expect(screen.queryByTestId('business-sales-period-all')).toBeNull();
    expect(salesCalls()).toEqual([
      { url: '/orders/sales', params: { period: 'today', status: 'all' } },
    ]);
    expect(listCalls()).toHaveLength(1);
  });

  it('going back to All loads the existing list', async () => {
    renderAt('/orders?period=today', <OrdersPage />);
    await screen.findByTestId('business-sales-summary');
    expect(listCalls()).toHaveLength(0);
    fireEvent.click(screen.getByTestId('business-sales-period-all'));
    await waitFor(() => expect(listCalls().length).toBe(1));
    expect(screen.queryByTestId('business-sales-summary')).toBeNull();
  });

  it('shows a clean empty state for By item', async () => {
    mockSalesOverride = { ...mockSalesResponse, items: [], orders: [] };
    renderAt('/orders?period=today&view=items', <OrdersPage />);
    const empty = await screen.findByTestId('business-sales-empty');
    expect(empty.textContent).toContain('No items sold in this period.');
  });

  it('renders French labels', async () => {
    await setupI18n('fr');
    renderAt('/orders?period=today&view=items', <OrdersPage />);
    await screen.findByTestId('business-sales-items');
    expect(screen.getByTestId('business-sales-view-items').textContent).toBe('Par article');
    expect(screen.getByTestId('business-sales-view-orders').textContent).toBe('Commandes');
    await setupI18n('en');
  });

  it('client orders are untouched: no period controls, no /orders/sales', async () => {
    mockProfile.current = clientProfile;
    renderAt('/orders?period=today&view=items', <OrdersPage />);
    await waitFor(() => expect(listCalls().length).toBe(1));
    expect(screen.queryByTestId('business-sales-controls')).toBeNull();
    expect(salesCalls()).toHaveLength(0);
  });
});

describe('Delegate orders: period and By item views', () => {
  it('bounded period uses /delegate/orders/sales and not the delegate list', async () => {
    mockProfile.current = delegateProfile;
    renderAt('/delegate/orders?period=today&view=orders', <DelegateOrdersPage />, '/delegate/orders');
    await screen.findByTestId('business-sales-orders');
    expect(salesCalls()).toEqual([
      { url: '/delegate/orders/sales', params: { period: 'today', status: 'all' } },
    ]);
    expect(listCalls()).toHaveLength(0);
    fireEvent.click(screen.getByTestId('business-sales-view-items'));
    await screen.findByTestId('business-sales-items');
    expect(salesCalls()).toHaveLength(1);
  });

  it('All keeps the existing delegate list', async () => {
    mockProfile.current = delegateProfile;
    renderAt('/delegate/orders', <DelegateOrdersPage />, '/delegate/orders');
    const delegateCalls = () =>
      mockCalls.filter((c) => c.url.startsWith('/delegate/orders?'));
    await waitFor(() => expect(delegateCalls().length).toBe(1));
    const query = new URLSearchParams(delegateCalls()[0].url.split('?')[1]);
    expect(JSON.parse(query.get('filters') ?? '{}')).toEqual(DELEGATE_ACTIVE_FILTER);
    expect(salesCalls()).toHaveLength(0);
  });
});

describe('BusinessAnalyticsPage currency', () => {
  const base = {
    orderCountByStatus: [],
    totalRevenue: 1500,
    orderCount: 1,
    deliveredCount: 1,
    cancelledCount: 0,
    topItems: [{ itemName: 'Rice', quantity: 2, totalRevenue: 1500 }],
    revenueByPeriod: [{ period: '2026-12', revenue: 1500, count: 1 }],
  };

  it('formats amounts in the currency returned by /analytics/business', async () => {
    mockAnalytics = { ...base, currency: 'CAD' };
    renderAt('/business/analytics', <BusinessAnalyticsPage />, '/business/analytics');
    await screen.findByText('Business Analytics');
    expect(document.body.textContent).toContain('1,500.00');
    expect(document.body.textContent).toContain('CAD');
    expect(document.body.textContent).not.toContain('USD');
  });

  it('falls back to the business currency when the API currency is null', async () => {
    mockAnalytics = { ...base, currency: null };
    renderAt('/business/analytics', <BusinessAnalyticsPage />, '/business/analytics');
    await screen.findByText('Business Analytics');
    expect(document.body.textContent).toContain('FCFA');
    expect(document.body.textContent).not.toContain('USD');
  });
});

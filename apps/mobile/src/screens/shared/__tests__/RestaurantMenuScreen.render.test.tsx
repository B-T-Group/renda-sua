import React from 'react';
import { fireEvent, screen, within } from '@testing-library/react-native';
import { renderWithProviders } from '../../../__tests__/test-utils';
import { ThemeProvider } from '../../../contexts/ThemeContext';
import i18n from '../../../i18n';
import type { RestaurantDish, RestaurantMenu, RestaurantRow } from '../../../types/restaurants';

const dish = (over: Partial<RestaurantDish> = {}): RestaurantDish => ({
  inventory_item_id: 'inv-1',
  item_id: 'item-1',
  name: 'Ndolé & plantain',
  description: 'Ndolé, beef, shrimp and fried ripe plantain.',
  image_url: null,
  currency: 'XAF',
  client_price: 3500,
  client_pickup_price: 3300,
  client_original_price: null,
  client_discounted_price: null,
  client_pickup_discounted_price: null,
  has_active_deal: false,
  deal_end_at: null,
  preparation_minutes: 20,
  pay_at_pickup_enabled: true,
  subcategory: { id: 'mains', name: 'Mains' },
  food_availability: null,
  ...over,
});

const restaurant = (over: Partial<RestaurantRow> = {}): RestaurantRow => ({
  business_location_id: 'loc-1',
  business_id: 'biz-1',
  name: 'Chez Mama Afrika',
  business_name: 'Mama Afrika',
  logo_url: null,
  cuisine_label: 'Cameroonian · Grill',
  is_restaurant: true,
  city: 'Bastos',
  state: 'Centre',
  country: 'CM',
  distance_meters: 1200,
  is_verified: true,
  can_accept_orders: true,
  is_open_now: true,
  next_change: { type: 'closes', at: '2026-12-16T21:00:00Z', local_time: '22:00', day: 'wednesday', is_today: true },
  timezone: 'Africa/Douala',
  operating_hours: null,
  order_modes: { delivery: true, pickup: true, eat_in: true },
  dish_count: 24,
  preview_dishes: [
    dish(),
    dish({ inventory_item_id: 'inv-2', name: 'Poulet DG', client_price: 4500 }),
    dish({ inventory_item_id: 'inv-3', name: 'Poisson braisé', client_price: 6000 }),
  ],
  ...over,
});

jest.mock('expo-crypto', () => ({ digestStringAsync: jest.fn(), CryptoDigestAlgorithm: {} }));

const mockNavigate = jest.fn();
const mockReplace = jest.fn();
let mockMenu: RestaurantMenu | null = null;
let mockNotFound = false;
let mockCartItems: unknown[] = [];
const mockSetHint = jest.fn();

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, replace: mockReplace, goBack: jest.fn() }),
  useRoute: () => ({ name: 'RestaurantMenu', params: { locationId: 'loc-1' } }),
}));

jest.mock('../../../stores/RootStore', () => ({
  useStore: () => ({
    auth: { isAuthenticated: false },
    cart: { items: mockCartItems, quantityForListing: () => 0, setCheckoutModeHint: mockSetHint },
  }),
}));

jest.mock('../../../hooks/useCatalogOrigin', () => ({
  useCatalogOrigin: () => ({ origin: null, resolved: true }),
}));

jest.mock('../../../hooks/useRestaurantMenu', () => ({
  useRestaurantMenu: () => ({
    menu: mockMenu,
    header: mockMenu?.restaurant ?? null,
    loading: false,
    error: null,
    notFound: mockNotFound,
    refetch: jest.fn(),
  }),
}));

jest.mock('../../../hooks/useCatalogVariantFlow', () => ({
  placeOrderParamsFromCatalog: jest.fn(),
  useCatalogVariantFlow: () => ({
    pickerItem: null,
    pickerOpen: false,
    closePicker: jest.fn(),
    onPickerConfirm: jest.fn(),
    requestBuy: jest.fn(),
    requestAddToCart: jest.fn(),
    confirmLabel: 'Add to cart',
  }),
}));

jest.mock('../../../components/browse/CatalogVariantPickerDialog', () => ({
  CatalogVariantPickerDialog: () => null,
}));

import RestaurantMenuScreen from '../RestaurantMenuScreen';

function menuFixture(): RestaurantMenu {
  return {
    restaurant: restaurant(),
    sections: [
      { id: 'starters', name: 'Starters', dishes: [dish({ inventory_item_id: 'beignets', name: 'Beignets haricots', client_price: 1500, client_pickup_price: 1400 })] },
      { id: 'mains', name: 'Mains', dishes: [dish(), dish({ inventory_item_id: 'inv-2', name: 'Poulet DG', client_price: 4500, client_pickup_price: 4200 })] },
    ],
  };
}

async function wrap() {
  return renderWithProviders(
    <ThemeProvider>
      <RestaurantMenuScreen />
    </ThemeProvider>
  );
}

describe('RestaurantMenuScreen', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en');
    mockMenu = menuFixture();
    mockNotFound = false;
    mockCartItems = [];
    mockNavigate.mockClear();
    mockSetHint.mockClear();
    mockReplace.mockClear();
  });

  it('shows the restaurant header, mode switch, section chips and menu rows at delivery buyer prices', async () => {
    await wrap();
    expect(screen.getByText('Chez Mama Afrika')).toBeTruthy();
    expect(screen.getByTestId('restaurant-mode-switch')).toBeTruthy();
    expect(screen.getAllByText('Starters').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Mains').length).toBeGreaterThan(0);
    expect(screen.getByText('Poulet DG')).toBeTruthy();
    expect(screen.getByText('4,500\u00a0FCFA')).toBeTruthy();
    expect(screen.queryByTestId('restaurant-cart-bar')).toBeNull();
  });

  it('puts the name, place and hours on the header panel', async () => {
    await wrap();
    const panel = screen.getByTestId('restaurant-header-panel');
    expect(within(panel).getByText('Chez Mama Afrika')).toBeTruthy();
    expect(within(panel).getByText(/Bastos/)).toBeTruthy();
    expect(within(panel).getByText(/Open now/)).toBeTruthy();
    expect(within(panel).queryByTestId('restaurant-mode-switch')).toBeNull();
  });

  it('switches to pickup buyer prices', async () => {
    await wrap();
    await fireEvent.press(screen.getByText('Pickup'));
    expect(screen.getByText('4,200\u00a0FCFA')).toBeTruthy();
    expect(screen.queryByText('4,500\u00a0FCFA')).toBeNull();
  });

  it('hides the switch when only one mode is offered', async () => {
    mockMenu = { ...menuFixture(), restaurant: restaurant({ order_modes: { delivery: false, pickup: true, eat_in: false } }) };
    await wrap();
    expect(screen.queryByTestId('restaurant-mode-switch')).toBeNull();
    expect(screen.getByText(/Pickup only/)).toBeTruthy();
  });

  it('shows the cart bar with this restaurant’s lines', async () => {
    mockCartItems = [
      { inventoryItemId: 'inv-1', quantity: 2, businessId: 'biz-1', businessLocationId: 'loc-1', itemData: { name: 'x', price: 3500, pickupPrice: 3300, currency: 'XAF' } },
    ];
    await wrap();
    expect(screen.getByTestId('restaurant-cart-bar')).toBeTruthy();
    expect(screen.getByText('7,000\u00a0FCFA')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('restaurant-cart-bar'));
    expect(mockNavigate).toHaveBeenCalledWith('Cart');
    expect(mockSetHint).toHaveBeenCalledWith('loc-1', 'delivery');
  });

  it('carries the chosen pickup mode to the cart', async () => {
    mockCartItems = [
      { inventoryItemId: 'inv-1', quantity: 1, businessId: 'biz-1', businessLocationId: 'loc-1', itemData: { name: 'x', price: 3500, pickupPrice: 3300, currency: 'XAF' } },
    ];
    await wrap();
    await fireEvent.press(screen.getByText('Pickup'));
    await fireEvent.press(screen.getByTestId('restaurant-cart-bar'));
    expect(mockSetHint).toHaveBeenCalledWith('loc-1', 'pickup');
  });

  it('falls back to the store page when the location is not a restaurant', async () => {
    mockMenu = { ...menuFixture(), restaurant: restaurant({ is_restaurant: false }) };
    await wrap();
    expect(mockReplace).toHaveBeenCalledWith('StoreDetail', { businessId: 'loc-1', foodOnly: true, classic: true });
  });

  it('opens a dish on tap', async () => {
    await wrap();
    await fireEvent.press(screen.getByText('Poulet DG'));
    expect(mockNavigate).toHaveBeenCalledWith('InventoryItemDetail', { inventoryItemId: 'inv-2' });
  });

  it('falls back to the store page when the restaurant has no public menu', async () => {
    mockMenu = null;
    mockNotFound = true;
    await wrap();
    expect(mockReplace).toHaveBeenCalledWith('StoreDetail', { businessId: 'loc-1', foodOnly: true, classic: true });
  });
});

import React from 'react';
import { fireEvent, screen } from '@testing-library/react-native';
import { renderWithProviders } from '../../../__tests__/test-utils';
import { ThemeProvider } from '../../../contexts/ThemeContext';
import i18n from '../../../i18n';
import { RestaurantCard } from '../RestaurantCard';
import { FoodRestaurantsFeed } from '../FoodRestaurantsFeed';
import type { RestaurantDish, RestaurantRow } from '../../../types/restaurants';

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

async function wrap(ui: React.ReactElement) {
  return renderWithProviders(<ThemeProvider>{ui}</ThemeProvider>);
}

describe('RestaurantCard', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en');
  });

  it('shows the restaurant, its open status, order modes and preview dishes at buyer prices', async () => {
    await wrap(<RestaurantCard restaurant={restaurant()} onOpen={jest.fn()} onOpenDish={jest.fn()} />);
    expect(screen.getByText('Chez Mama Afrika')).toBeTruthy();
    expect(screen.getByText(/Cameroonian · Grill · Bastos · 1 km from you · 24 dishes/)).toBeTruthy();
    expect(screen.getByText(/Open · Closes 10/)).toBeTruthy();
    expect(screen.getByText('Delivery')).toBeTruthy();
    expect(screen.getByText('Pickup')).toBeTruthy();
    expect(screen.getByText('Eat in')).toBeTruthy();
    expect(screen.getByText('Poulet DG')).toBeTruthy();
    expect(screen.getByText('4,500\u00a0FCFA')).toBeTruthy();
  });

  it('opens the menu from the card and a dish from its tile', async () => {
    const onOpen = jest.fn();
    const onOpenDish = jest.fn();
    await wrap(<RestaurantCard restaurant={restaurant()} onOpen={onOpen} onOpenDish={onOpenDish} />);
    await fireEvent.press(screen.getByTestId('restaurant-see-menu'));
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ business_location_id: 'loc-1' }));
    await fireEvent.press(screen.getByText('Poisson braisé'));
    expect(onOpenDish.mock.calls[0][1].inventory_item_id).toBe('inv-3');
  });

  it('shows pickup buyer prices for a pickup-only restaurant', async () => {
    await wrap(
      <RestaurantCard
        restaurant={restaurant({ order_modes: { delivery: false, pickup: true, eat_in: false } })}
        onOpen={jest.fn()}
        onOpenDish={jest.fn()}
      />
    );
    expect(screen.getAllByText('3,300\u00a0FCFA').length).toBeGreaterThan(0);
    expect(screen.queryByText('Delivery')).toBeNull();
  });

  it('uses French copy', async () => {
    await i18n.changeLanguage('fr');
    await wrap(
      <RestaurantCard
        restaurant={restaurant({ is_open_now: false, next_change: { type: 'opens', at: '', local_time: '11:00', day: 'thursday', is_today: true } })}
        onOpen={jest.fn()}
        onOpenDish={jest.fn()}
      />
    );
    expect(screen.getByText(/Fermé · Ouvre à 11/)).toBeTruthy();
    expect(screen.getByText(/Voir tout le menu/)).toBeTruthy();
    expect(screen.getByText('Sur place')).toBeTruthy();
    expect(screen.getByText('4\u00a0500\u00a0FCFA')).toBeTruthy();
  });
});

describe('FoodRestaurantsFeed', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en');
  });

  it('lists restaurants with a title and count, and no dish grid', async () => {
    await wrap(
      <FoodRestaurantsFeed
        restaurants={[restaurant(), restaurant({ business_location_id: 'loc-2', name: 'Le Braisé' })]}
        total={6}
        loading={false}
        loadingMore={false}
        error={null}
        hasMore
        search=""
        onOpen={jest.fn()}
        onOpenDish={jest.fn()}
        onLoadMore={jest.fn()}
        onRetry={jest.fn()}
      />
    );
    expect(screen.getByText('Restaurants near you')).toBeTruthy();
    expect(screen.getByText('6 restaurants')).toBeTruthy();
    expect(screen.getByText('Le Braisé')).toBeTruthy();
    expect(screen.getByTestId('food-restaurants-more')).toBeTruthy();
  });

  it('explains an empty dish search', async () => {
    await wrap(
      <FoodRestaurantsFeed
        restaurants={[]}
        total={0}
        loading={false}
        loadingMore={false}
        error={null}
        hasMore={false}
        search="pizza"
        onOpen={jest.fn()}
        onOpenDish={jest.fn()}
        onLoadMore={jest.fn()}
        onRetry={jest.fn()}
      />
    );
    expect(screen.getByText('No restaurant serves “pizza” yet')).toBeTruthy();
  });
});

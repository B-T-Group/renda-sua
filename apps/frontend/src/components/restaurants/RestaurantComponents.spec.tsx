import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import RestaurantListCard from './RestaurantListCard';
import MenuDishRow from './MenuDishRow';
import type { RestaurantDish, RestaurantRow } from '../../types/restaurants';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_key: string, defaultValue?: string, opts?: Record<string, unknown>) =>
      typeof defaultValue === 'string'
        ? defaultValue.replace(/\{\{(\w+)\}\}/g, (_m, k) => String(opts?.[k] ?? ''))
        : _key,
    i18n: { language: 'en' },
  }),
}));

const dish = (id: string, name: string, price: number): RestaurantDish => ({
  inventory_item_id: id,
  item_id: id,
  name,
  description: 'Tasty',
  image_url: null,
  currency: 'XAF',
  client_price: price,
  client_pickup_price: price - 100,
  client_original_price: null,
  client_discounted_price: null,
  client_pickup_discounted_price: null,
  has_active_deal: false,
  deal_end_at: null,
  preparation_minutes: 20,
  pay_at_pickup_enabled: true,
  subcategory: null,
  food_availability: null,
});

const restaurant: RestaurantRow = {
  business_location_id: 'loc-1',
  business_id: 'biz-1',
  name: 'Chez Mama Afrika',
  business_name: 'Mama',
  logo_url: null,
  cuisine_label: 'Cameroonian · Grill',
  is_restaurant: true,
  city: 'Bastos',
  state: 'CE',
  country: 'CM',
  distance_meters: 1200,
  is_verified: true,
  can_accept_orders: true,
  is_open_now: true,
  next_change: { type: 'closes', at: '', local_time: '22:00', day: 'monday', is_today: true },
  timezone: 'Africa/Douala',
  operating_hours: null,
  order_modes: { delivery: true, pickup: true, eat_in: false },
  dish_count: 24,
  preview_dishes: [
    dish('a', 'Ndolé', 3500),
    dish('b', 'Poulet DG', 4500),
    dish('c', 'Poisson', 6000),
    dish('d', 'Beignets', 1000),
    dish('e', 'Extra', 500),
  ],
};

describe('RestaurantListCard', () => {
  it('shows the restaurant, its facts, modes, up to 4 preview dishes and the full menu link', () => {
    render(
      <MemoryRouter>
        <RestaurantListCard restaurant={restaurant} />
      </MemoryRouter>
    );
    expect(screen.getByText('Chez Mama Afrika')).toBeTruthy();
    expect(screen.getByText(/Cameroonian · Grill · Bastos · 1 km from you · 24 dishes/)).toBeTruthy();
    expect(screen.getByText('Delivery')).toBeTruthy();
    expect(screen.getByText('Pickup')).toBeTruthy();
    expect(screen.queryByText('Eat in')).toBeNull();
    expect(screen.getByText('Open')).toBeTruthy();
    expect(screen.getByText('Ndolé')).toBeTruthy();
    expect(screen.queryByText('Extra')).toBeNull();
    expect(screen.getByText(/3,500 FCFA/)).toBeTruthy();
    const cta = screen.getByText('See full menu · 24 dishes');
    expect(cta.closest('a')?.getAttribute('href')).toBe('/store/loc-1?menu=food');
  });
});

describe('MenuDishRow', () => {
  it('shows the buyer price for the selected mode and adds on +', () => {
    const onAdd = jest.fn();
    const d = dish('a', 'Ndolé', 3500);
    const { rerender } = render(
      <MenuDishRow dish={d} mode="delivery" quantity={0} canOrder onAdd={onAdd} onRemove={jest.fn()} />
    );
    expect(screen.getByText(/3,500 FCFA/)).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Add Ndolé to your order'));
    expect(onAdd).toHaveBeenCalledWith(d);
    rerender(<MenuDishRow dish={d} mode="pickup" quantity={0} canOrder onAdd={onAdd} onRemove={jest.fn()} />);
    expect(screen.getByText(/3,400 FCFA/)).toBeTruthy();
  });

  it('shows a quantity stepper when the dish is in the cart and hides controls when ordering is off', () => {
    const onRemove = jest.fn();
    const d = dish('a', 'Ndolé', 3500);
    const { rerender } = render(
      <MenuDishRow dish={d} mode="delivery" quantity={2} canOrder onAdd={jest.fn()} onRemove={onRemove} />
    );
    expect(screen.getByText('2')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Remove one Ndolé'));
    expect(onRemove).toHaveBeenCalledWith(d);
    rerender(<MenuDishRow dish={d} mode="delivery" quantity={0} canOrder={false} onAdd={jest.fn()} onRemove={onRemove} />);
    expect(screen.queryByLabelText('Add Ndolé to your order')).toBeNull();
  });

  it('keeps an unavailable dish visible and blocks adding it', () => {
    const onAdd = jest.fn();
    const d = {
      ...dish('a', 'Coffee', 1500),
      food_availability: {
        has_schedule: true,
        is_open_now: false,
        is_marked_unavailable_today: false,
        is_available_now: false,
        next_opening_at: '2026-08-25T08:00:00.000Z',
        timezone: 'Africa/Douala',
        slots: [],
      },
    };
    render(
      <MenuDishRow dish={d} mode="pickup" quantity={0} canOrder onAdd={onAdd} onRemove={jest.fn()} />
    );
    expect(screen.getByText('Coffee')).toBeTruthy();
    expect(screen.getByText(/Available again/)).toBeTruthy();
    expect(screen.getByText(/09:00/)).toBeTruthy();
    expect(screen.queryByLabelText('Add Coffee to your order')).toBeNull();
    expect(onAdd).not.toHaveBeenCalled();
  });
});

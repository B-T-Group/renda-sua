/**
 * Web client Home "In progress" card: table chip next to the status chip when
 * the eat-in order has a table, nothing otherwise.
 */
import { render, screen } from '@testing-library/react';
import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import type { Order } from '../../hooks/useOrders';
import ClientHomeOrdersStrip from './ClientHomeOrdersStrip';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_key: string, fallback?: string, opts?: Record<string, unknown>) =>
      (fallback ?? _key).replace(/\{\{(\w+)\}\}/g, (_m, k) => String(opts?.[k] ?? '')),
    i18n: { language: 'en' },
  }),
}));

const order = (over: Record<string, unknown>) =>
  ({
    id: 'o1',
    order_number: '11403387',
    current_status: 'ready_for_pickup',
    fulfillment_method: 'pickup',
    business_location: { name: 'Demo CA Business' },
    order_items: [],
    ...over,
  }) as unknown as Order;

const show = (over: Record<string, unknown>) =>
  render(
    <MemoryRouter>
      <ClientHomeOrdersStrip orders={[order(over)]} totalActive={1} />
    </MemoryRouter>
  );

it('shows the table chip for an eat-in order with a table', () => {
  show({ eat_in: true, table_label: 'T4' });
  expect(screen.getByTestId('home-order-table-chip').textContent).toContain('Table T4');
});

it('shows no table chip when the eat-in order has no table yet', () => {
  show({ eat_in: true, table_label: null });
  expect(screen.queryByTestId('home-order-table-chip')).toBeNull();
});

it('shows no table chip for a pickup order', () => {
  show({ eat_in: false, table_label: 'T4' });
  expect(screen.queryByTestId('home-order-table-chip')).toBeNull();
});

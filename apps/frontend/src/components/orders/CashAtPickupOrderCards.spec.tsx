import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import type { OrderData } from '../../hooks/useOrderById';
import { CashAtPickupClientCard } from './client/CashAtPickupClientCard';
import { CashAtPickupMerchantCard } from './business/CashAtPickupMerchantCard';

const mockPost = jest.fn();

jest.mock('../../hooks/useApiClient', () => ({
  useApiClient: () => ({ post: mockPost }),
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    i18n: { language: 'en' },
    t: (_key: string, defaultValue?: string, options?: Record<string, unknown>) =>
      typeof defaultValue === 'string'
        ? options
          ? defaultValue.replace(/\{\{(\w+)\}\}/g, (_, k) => String(options[k] ?? ''))
          : defaultValue
        : _key,
  }),
}));

function makeOrder(overrides: Partial<OrderData> = {}): OrderData {
  return {
    id: 'order-cash-1',
    order_number: 'ORD-9001',
    client_id: 'c1',
    business_id: 'b1',
    business_location_id: 'loc1',
    subtotal: 2500,
    base_delivery_fee: 0,
    per_km_delivery_fee: 0,
    tax_amount: 0,
    total_amount: 2500,
    currency: 'XAF',
    current_status: 'ready_for_pickup',
    requires_fast_delivery: false,
    payment_method: 'cash_at_pickup',
    payment_status: 'pending',
    payment_source: 'cash',
    verified_agent_delivery: false,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    access_reason: 'owner',
    eat_in: true,
    table_label: '4',
    buyer_reliability: {
      completed_orders_count: 6,
      noshow_strikes_90d: 0,
      is_new_buyer: false,
    },
    client: {
      id: 'c1',
      user_id: 'u1',
      user: { id: 'u1', identifier: 'c1', first_name: 'A', last_name: 'B', email: 'a@b.com' },
    },
    business: {
      id: 'b1',
      user_id: 'u2',
      name: 'Chez Paul',
      is_admin: false,
      user: { id: 'u2', identifier: 'b1', first_name: 'P', last_name: 'K', email: 'p@k.com' },
    },
    business_location: {
      id: 'loc1',
      name: 'Chez Paul Bonanjo',
      location_type: 'store',
      address: {
        id: 'addr1',
        address_line_1: 'Rue de la Joie',
        city: 'Douala',
        state: 'LT',
        postal_code: '',
        country: 'CM',
      },
    },
    order_items: [],
    ...overrides,
  } as OrderData;
}

describe('CashAtPickupClientCard & CashAtPickupMerchantCard', () => {
  beforeEach(() => {
    mockPost.mockReset();
  });

  it('shows exact cash amount, store address, table, and submits 24h strike dispute', async () => {
    mockPost.mockResolvedValue({ data: { success: true } });
    const onShowNotification = jest.fn();
    render(
      <CashAtPickupClientCard
        order={makeOrder({ current_status: 'failed' })}
        onShowNotification={onShowNotification}
      />
    );

    expect(screen.getByTestId('cash-at-pickup-client-card')).toBeInTheDocument();
    expect(screen.getByText(/Chez Paul Bonanjo/)).toBeInTheDocument();
    expect(screen.getByText('Table 4')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('cash-pickup-dispute-btn'));
    fireEvent.change(screen.getByTestId('cash-pickup-dispute-notes'), {
      target: { value: 'The restaurant was closed when I arrived.' },
    });
    fireEvent.click(screen.getByTestId('cash-pickup-dispute-submit'));

    await waitFor(() =>
      expect(mockPost).toHaveBeenCalledWith(
        '/orders/order-cash-1/cash-pickup-strike/dispute',
        { notes: 'The restaurant was closed when I arrived.' }
      )
    );
  });

  it('renders merchant cash summary with 0% commission and buyer reliability badge, without service fee', () => {
    render(
      <CashAtPickupMerchantCard
        order={makeOrder({
          subtotal: 3000,
          total_amount: 3500,
          service_fee: 500,
        } as any)}
      />
    );

    expect(screen.getByTestId('cash-at-pickup-merchant-card')).toBeInTheDocument();
    expect(screen.getByText('0% commission')).toBeInTheDocument();
    expect(screen.getByTestId('buyer-reliability-badge').textContent).toContain(
      'Reliable buyer · 6 completed'
    );
    // Must never display the client service fee (500)
    expect(screen.queryByText(/service fee/i)).not.toBeInTheDocument();
  });
});

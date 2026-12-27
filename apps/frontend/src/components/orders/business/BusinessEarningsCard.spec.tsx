import { render, screen } from '@testing-library/react';
import React from 'react';
import type { OrderData } from '../../../hooks/useOrderById';
import { BusinessEarningsCard } from './BusinessEarningsCard';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, defaultValue?: string, opts?: Record<string, unknown>) => {
      const template = typeof defaultValue === 'string' ? defaultValue : key;
      if (!opts) return template;
      return template.replace(/\{\{(\w+)\}\}/g, (_, k) => String(opts[k] ?? ''));
    },
    i18n: { language: 'en' },
  }),
}));

jest.mock('../../../hooks/useApiClient', () => ({
  useApiClient: () => null,
}));

function baseOrder(overrides: Partial<OrderData> = {}): OrderData {
  return {
    id: 'ord-1',
    order_number: 'RS-4821',
    client_id: 'c-1',
    business_id: 'b-1',
    business_location_id: 'loc-1',
    delivery_address_id: 'addr-1',
    subtotal: 10000,
    tax_amount: 0,
    service_fee: 500, // Must NEVER be rendered to the business
    pricing_version: 2,
    commission_pricing_mode: 'included_in_price',
    merchant_items_subtotal: 9300,
    item_tax_amount: 0,
    business_net_total: 9300,
    currency: 'XAF',
    current_status: 'confirmed',
    created_at: '2026-12-26T14:20:00Z',
    updated_at: '2026-12-26T14:20:00Z',
    order_items: [],
    ...overrides,
  } as OrderData;
}

describe('BusinessEarningsCard', () => {
  it('renders listed subtotal, Rendasua commission deduction, and payout for included_in_price orders without client service fee', () => {
    render(<BusinessEarningsCard order={baseOrder({ commission_rate_bps: 700 })} />);
    expect(screen.getByText('Listed subtotal')).toBeInTheDocument();
    expect(screen.getByText('Rendasua commission (7%)')).toBeInTheDocument();
    expect(screen.getByText('Your payout')).toBeInTheDocument();
    expect(screen.getByTestId('business-earnings-included-note').textContent).toContain(
      'Commission included in the listed price.'
    );
    expect(screen.queryByText(/service fee/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/500/)).not.toBeInTheDocument();
  });

  it('keeps existing net-pricing view for added_to_price orders', () => {
    render(
      <BusinessEarningsCard
        order={baseOrder({
          commission_pricing_mode: 'added_to_price',
          subtotal: 10700,
          merchant_items_subtotal: 10000,
          business_net_total: 10000,
        })}
      />
    );
    expect(screen.getByText('Item cost (your price)')).toBeInTheDocument();
    expect(screen.getByText('You earn')).toBeInTheDocument();
    expect(screen.queryByTestId('business-earnings-included-note')).not.toBeInTheDocument();
  });
});

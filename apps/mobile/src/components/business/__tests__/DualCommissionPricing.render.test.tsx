import React from 'react';
import { screen } from '@testing-library/react-native';
import { renderWithProviders } from '../../../__tests__/test-utils';
import { ThemeProvider } from '../../../contexts/ThemeContext';
import { BuyerPriceHint } from '../BuyerPriceHint';
import { BusinessEarningsCard } from '../BusinessEarningsCard';
import type { BusinessOrder } from '../../../types/business/orders';

jest.mock('../../../hooks/business/useSellerCommissionRate', () => ({
  useSellerCommissionRate: () => 7,
  useSellerPickupCommissionRate: () => null,
  parsePriceInput: (v: unknown) => {
    const n = Number(String(v ?? '').replace(',', '.'));
    return String(v ?? '').trim() !== '' && Number.isFinite(n) ? n : null;
  },
}));

jest.mock('../../../services/orderDocumentsApi', () => ({
  openOrderStatement: jest.fn(async () => true),
}));

function wrap(ui: React.ReactElement) {
  return renderWithProviders(<ThemeProvider>{ui}</ThemeProvider>);
}

describe('BuyerPriceHint dual commission modes', () => {
  it('shows net-pricing preview under added_to_price', async () => {
    await wrap(<BuyerPriceHint price="10000" currency="XAF" pricingMode="added_to_price" />);
    expect(screen.getByTestId('buyer-price-hint-buyers-will-see')).toBeTruthy();
    expect(screen.queryByTestId('buyer-price-hint-included-breakdown')).toBeNull();
  });

  it('shows buyer price, commission deduction, and merchant payout under included_in_price', async () => {
    await wrap(<BuyerPriceHint price="10000" currency="XAF" pricingMode="included_in_price" />);
    expect(screen.getByTestId('buyer-price-hint-included-breakdown')).toBeTruthy();
    expect(screen.getByText('You receive')).toBeTruthy();
    expect(screen.queryByText(/service fee/i)).toBeNull();
  });
});

describe('BusinessEarningsCard order snapshot mode', () => {
  const baseOrder = {
    id: 'ord-1',
    order_number: 'RS-4821',
    client_id: 'c1',
    business_id: 'b1',
    business_location_id: 'l1',
    delivery_address_id: 'a1',
    tax_amount: 0,
    service_fee: 500,
    currency: 'XAF',
    current_status: 'confirmed',
    pricing_version: 2,
    subtotal: 10000,
    commission_amount: 700,
    merchant_items_subtotal: 9300,
    item_tax_amount: 0,
    business_net_total: 9300,
  } as BusinessOrder;

  it('shows listed subtotal, commission deduction, and payout for included_in_price orders', async () => {
    await wrap(
      <BusinessEarningsCard
        order={{ ...baseOrder, commission_pricing_mode: 'included_in_price' }}
        locale="en-US"
      />
    );
    expect(screen.getByText('Listed subtotal')).toBeTruthy();
    expect(screen.getByText('Your payout')).toBeTruthy();
    expect(screen.getByTestId('business-earnings-included-note')).toBeTruthy();
    expect(screen.queryByText(/service fee/i)).toBeNull();
  });

  it('keeps existing added_to_price earnings layout for added_to_price orders', async () => {
    await wrap(
      <BusinessEarningsCard
        order={{
          ...baseOrder,
          commission_pricing_mode: 'added_to_price',
          merchant_items_subtotal: 10000,
          business_net_total: 10000,
        }}
        locale="en-US"
      />
    );
    expect(screen.getByText('Item cost (your price)')).toBeTruthy();
    expect(screen.getByText('You earn')).toBeTruthy();
    expect(screen.queryByTestId('business-earnings-included-note')).toBeNull();
  });
});

import { render, screen } from '@testing-library/react';
import React from 'react';
import { BuyerPriceHint, BuyerPriceLine } from './BuyerPriceHint';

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

jest.mock('../../hooks/useSellerCommissionRate', () => ({
  useSellerCommissionRate: () => 7,
  parsePriceInput: (v: string | number | null | undefined) => {
    if (v == null || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  },
}));

describe('BuyerPriceHint & BuyerPriceLine', () => {
  it('shows buyer price markup under added_to_price mode', () => {
    render(<BuyerPriceHint price={10000} currency="XAF" pricingMode="added_to_price" />);
    expect(screen.getByTestId('buyer-price-hint-buyers-will-see')).toBeInTheDocument();
    expect(screen.getByText(/10,700/)).toBeInTheDocument();
    expect(screen.queryByText(/service fee/i)).not.toBeInTheDocument();
  });

  it('shows commission deduction and merchant payout under included_in_price mode', () => {
    render(<BuyerPriceHint price={10000} currency="XAF" pricingMode="included_in_price" />);
    expect(screen.getByTestId('buyer-price-hint-included-breakdown')).toBeInTheDocument();
    expect(
      screen.getByText("Price buyers will see (includes Rendasua's 7% commission).")
    ).toBeInTheDocument();
    expect(screen.getByText('Rendasua commission (7%)')).toBeInTheDocument();
    expect(screen.getByTestId('buyer-price-hint-you-receive').textContent).toMatch(/9,300/);
    expect(screen.queryByText(/service fee/i)).not.toBeInTheDocument();
  });

  it('renders BuyerPriceLine for included_in_price with buyer price and payout', () => {
    render(<BuyerPriceLine price={10000} currency="XAF" pricingMode="included_in_price" />);
    const line = screen.getByTestId('buyer-price-line');
    expect(line.textContent).toMatch(/10,000/);
    expect(line.textContent).toMatch(/9,300/);
    expect(line.textContent).toMatch(/7% commission/);
  });
});

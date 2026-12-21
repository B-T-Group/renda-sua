import React from 'react';
import { act, screen, waitFor } from '@testing-library/react-native';
import { renderWithProviders } from '../../../__tests__/test-utils';
import { ThemeProvider } from '../../../contexts/ThemeContext';
import { BuyerPriceHint, BuyerPriceLine } from '../BuyerPriceHint';
import { businessApi } from '../../../services/businessApi';
import { resetCommissionPercentCache } from '../../../hooks/business/useCommissionPercent';

// Real useSellerCommissionRate / useCommissionPercent: the crash happens when the
// commission rates load after the first render, so the API call is deferred here.
jest.mock('../../../services/businessApi', () => ({
  businessApi: { accountType: { get: jest.fn() } },
}));

const getAccountType = businessApi.accountType.get as jest.Mock;

function deferredRates() {
  let resolve!: (value: unknown) => void;
  getAccountType.mockImplementation(
    () =>
      new Promise((r) => {
        resolve = r;
      })
  );
  return async () => {
    await act(async () => {
      resolve({
        success: true,
        data: {
          accountType: 'standard',
          commissionPercentage: 12,
          pickupCommissionPercentage: 5,
          lockedUntil: null,
          countryCode: 'CA',
          plans: [],
        },
      });
    });
  };
}

const wrap = (ui: React.ReactElement) =>
  renderWithProviders(<ThemeProvider>{ui}</ThemeProvider>);

beforeEach(() => {
  resetCommissionPercentCache();
  getAccountType.mockReset();
});

describe('BuyerPriceHint hooks stay stable when commission rates load', () => {
  it('does not crash when the rates arrive after the first render (price typed)', async () => {
    const load = deferredRates();
    await wrap(<BuyerPriceHint price="100" currency="CAD" />);
    expect(screen.queryByTestId('buyer-price-hint-buyers-will-see')).toBeNull();

    await load();

    await waitFor(() =>
      expect(screen.getByTestId('buyer-price-hint-buyers-will-see')).toBeTruthy()
    );
    expect(screen.getByTestId('buyer-price-hint-pickup')).toBeTruthy();
  });

  it('does not crash when the price goes from empty to typed after the rates loaded', async () => {
    const load = deferredRates();
    const view = await wrap(<BuyerPriceHint price="" currency="CAD" />);
    await load();
    await view.rerender(
      <ThemeProvider>
        <BuyerPriceHint price="50" currency="CAD" />
      </ThemeProvider>
    );
    await waitFor(() =>
      expect(screen.getByTestId('buyer-price-hint-buyers-will-see')).toBeTruthy()
    );
  });

  it('BuyerPriceLine survives the rates loading after mount', async () => {
    const load = deferredRates();
    await wrap(<BuyerPriceLine price="100" currency="CAD" />);
    expect(screen.queryByTestId('buyer-price-line')).toBeNull();
    await load();
    await waitFor(() => expect(screen.getByTestId('buyer-price-line')).toBeTruthy());
  });
});

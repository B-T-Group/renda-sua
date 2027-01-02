import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { PriceNegotiationByMarketSection } from './PriceNegotiationByMarketSection';

const mockUpdate = jest.fn().mockResolvedValue({});
const mockRefresh = jest.fn().mockResolvedValue(undefined);

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_key: string, fallback?: string) => fallback ?? _key,
    i18n: { language: 'en' },
  }),
}));

jest.mock('../../hooks/useApplicationConfigurations', () => ({
  useApplicationConfigurations: () => ({
    configurations: [
      {
        id: 'cfg-cm',
        config_key: 'price_negotiation_enabled',
        config_name: 'Price Negotiation Enabled (Cameroon)',
        data_type: 'boolean',
        boolean_value: true,
        country_code: 'CM',
        status: 'active',
        version: 1,
        created_at: '',
        updated_at: '',
      },
      {
        id: 'cfg-ca',
        config_key: 'price_negotiation_enabled',
        config_name: 'Price Negotiation Enabled (Canada)',
        data_type: 'boolean',
        boolean_value: false,
        country_code: 'CA',
        status: 'active',
        version: 1,
        created_at: '',
        updated_at: '',
      },
    ],
    loading: false,
    error: null,
    updateConfiguration: mockUpdate,
    refreshConfigurations: mockRefresh,
  }),
}));

describe('PriceNegotiationByMarketSection', () => {
  beforeEach(() => {
    mockUpdate.mockClear();
    mockRefresh.mockClear();
  });

  it('renders markets and persists toggled switches on Save changes', async () => {
    render(<PriceNegotiationByMarketSection />);

    expect(screen.getByText('Price negotiation by market')).toBeTruthy();
    expect(screen.getByTestId('market-negotiation-row-CM')).toBeTruthy();
    expect(screen.getByTestId('market-negotiation-row-CA')).toBeTruthy();

    const saveBtn = screen.getByTestId('admin-save-market-negotiation') as HTMLButtonElement;
    expect(saveBtn.disabled).toBe(true);

    const caSwitch = screen.getByLabelText('Canada price negotiation');
    fireEvent.click(caSwitch);
    expect(saveBtn.disabled).toBe(false);

    fireEvent.click(saveBtn);
    await waitFor(() => {
      expect(mockUpdate).toHaveBeenCalledWith('cfg-ca', { boolean_value: true });
      expect(mockRefresh).toHaveBeenCalled();
    });
  });
});

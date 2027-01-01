import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import React from 'react';
import type { BusinessLocation } from '../../../hooks/useBusinessLocations';
import CommissionPricingModeCard from './CommissionPricingModeCard';

const mockEnqueueSnackbar = jest.fn();

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (
      key: string,
      defaultValueOrOpts?: unknown,
      maybeOpts?: Record<string, unknown>
    ) => {
      const template =
        typeof defaultValueOrOpts === 'string' ? defaultValueOrOpts : key;
      const opts =
        typeof defaultValueOrOpts === 'object' && defaultValueOrOpts !== null
          ? (defaultValueOrOpts as Record<string, unknown>)
          : maybeOpts;
      if (!opts) return template;
      return template.replace(/\{\{(\w+)\}\}/g, (_, k) =>
        String(opts[k] ?? '')
      );
    },
    i18n: { language: 'en' },
  }),
}));

jest.mock('notistack', () => ({
  useSnackbar: () => ({ enqueueSnackbar: mockEnqueueSnackbar }),
}));

jest.mock('../../../hooks/usePublicBusinessPricing', () => ({
  usePublicBusinessPricing: (country?: string | null) => ({
    pricing: {
      countryCode: country || 'CM',
      itemCommissionPercent: country === 'CA' ? 12 : 7,
      restaurantCommissionPercent: 5,
    },
    loading: false,
    error: null,
    refetch: jest.fn(),
  }),
}));

function makeLocation(
  overrides: Partial<BusinessLocation> = {}
): BusinessLocation {
  return {
    id: 'loc-1',
    name: 'Akwa',
    address: {
      id: 'a1',
      address_line_1: 'Rue Joss',
      city: 'Douala',
      state: 'LT',
      postal_code: '',
      country: 'CM',
    },
    is_active: true,
    is_primary: true,
    location_type: 'store',
    created_at: '',
    updated_at: '',
    commission_pricing_mode: 'added_to_price',
    ...overrides,
  };
}

describe('CommissionPricingModeCard', () => {
  beforeEach(() => {
    mockEnqueueSnackbar.mockClear();
  });

  it('requires confirmation before switching mode and saves on confirm', async () => {
    const updateLocation = jest.fn().mockResolvedValue({});
    render(
      <CommissionPricingModeCard
        location={makeLocation({ commission_pricing_mode: 'added_to_price' })}
        isOwnBusiness
        updateLocation={updateLocation}
      />
    );

    const saveBtn = screen.getByTestId('commission-mode-save-btn');
    expect(saveBtn).toBeDisabled();

    fireEvent.click(
      screen.getByTestId('commission-mode-option-included_in_price')
    );
    expect(saveBtn).toBeEnabled();

    fireEvent.click(saveBtn);
    expect(
      screen.getByTestId('commission-mode-confirm-dialog')
    ).toBeInTheDocument();
    expect(updateLocation).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('commission-mode-confirm-btn'));
    await waitFor(() =>
      expect(updateLocation).toHaveBeenCalledWith('loc-1', {
        commission_pricing_mode: 'included_in_price',
      })
    );
    expect(mockEnqueueSnackbar).toHaveBeenCalledWith(
      'Commission pricing model updated for this location.',
      { variant: 'success' }
    );
  });

  it.each([
    ['CM', false, 'The client sees 10,700 FCFA.'],
    ['CM', true, 'The client sees 10,500 FCFA.'],
    ['CA', false, 'The client sees 112 CAD.'],
  ])(
    'shows the example for country %s and restaurant %s',
    (country, restaurant, text) => {
      const base = makeLocation();
      render(
        <CommissionPricingModeCard
          location={{
            ...base,
            address: { ...base.address, country: country as string },
            is_restaurant: restaurant as boolean,
          }}
          isOwnBusiness
          updateLocation={jest.fn()}
        />
      );
      expect(
        screen
          .getByTestId('commission-example-added_to_price')
          .textContent?.replace(/\u00a0/g, ' ')
      ).toContain(text);
    }
  );

  it('is read-only for non-owners (delegates/managers) with no save button', () => {
    const updateLocation = jest.fn();
    render(
      <CommissionPricingModeCard
        location={makeLocation({ commission_pricing_mode: 'added_to_price' })}
        isOwnBusiness={false}
        updateLocation={updateLocation}
      />
    );

    expect(
      screen.getByTestId('commission-mode-owner-only')
    ).toBeInTheDocument();
    expect(
      screen.queryByTestId('commission-mode-save-btn')
    ).not.toBeInTheDocument();
    expect(
      screen.getByTestId('commission-mode-radio-included_in_price')
    ).toBeDisabled();
    fireEvent.click(
      screen.getByTestId('commission-mode-option-included_in_price')
    );
    expect(updateLocation).not.toHaveBeenCalled();
  });

  it('shows owner-only error and reverts selection on 403', async () => {
    const updateLocation = jest
      .fn()
      .mockRejectedValue({ response: { status: 403 } });
    render(
      <CommissionPricingModeCard
        location={makeLocation({ commission_pricing_mode: 'added_to_price' })}
        isOwnBusiness
        updateLocation={updateLocation}
      />
    );

    fireEvent.click(
      screen.getByTestId('commission-mode-option-included_in_price')
    );
    fireEvent.click(screen.getByTestId('commission-mode-save-btn'));
    fireEvent.click(screen.getByTestId('commission-mode-confirm-btn'));

    await waitFor(() =>
      expect(
        screen.getByText(
          'Only the business owner can change the commission pricing model.'
        )
      ).toBeInTheDocument()
    );
    expect(
      screen.getByTestId('commission-mode-radio-added_to_price')
    ).toBeChecked();
  });
  it.each(['added_to_price', 'included_in_price'] as const)(
    'marks commission included as recommended and preserves saved mode %s',
    (mode) => {
      const updateLocation = jest.fn();
      render(
        <CommissionPricingModeCard
          location={makeLocation({ commission_pricing_mode: mode })}
          isOwnBusiness
          updateLocation={updateLocation}
        />
      );
      const included = screen.getByTestId(
        'commission-mode-option-included_in_price'
      );
      const added = screen.getByTestId('commission-mode-option-added_to_price');
      expect(within(included).getByText('Recommended')).toBeInTheDocument();
      expect(within(added).queryByText('Recommended')).not.toBeInTheDocument();
      expect(
        within(included).getByText('Simple prices for your customers')
      ).toBeInTheDocument();
      expect(screen.queryByText('Default')).not.toBeInTheDocument();
      expect(screen.getByTestId('commission-mode-radio-' + mode)).toBeChecked();
      expect(screen.getByTestId('commission-mode-save-btn')).toBeDisabled();
      expect(updateLocation).not.toHaveBeenCalled();
    }
  );
});

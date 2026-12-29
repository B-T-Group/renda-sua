import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { WORKING_HOURS_PRESET_EVERY_DAY } from '../business/location-setup';
import { AddBusinessPersonaDialog } from './AddBusinessPersonaDialog';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_key: string, fallback?: string) => fallback || _key,
    i18n: { language: 'en' },
  }),
}));

jest.mock('../../hooks/usePublicBusinessPricing', () => ({
  usePublicBusinessPricing: () => ({
    pricing: {
      countryCode: 'CM',
      itemCommissionPercent: 7,
      restaurantCommissionPercent: 5,
      plans: [{ id: 'STANDARD', commissionPercent: 7 }],
      launchPromo: null,
    },
    loading: false,
    error: null,
    refetch: jest.fn(),
  }),
}));

// ReferralCodeEntryButton is intentionally NOT mocked: it only has a default
// export, and a named import rendered undefined and crashed this dialog.
jest.mock('../../hooks/useAgentReferralLookup', () => ({
  useAgentReferralLookup: () => ({
    result: null,
    loading: false,
    error: null,
  }),
}));

describe('AddBusinessPersonaDialog', () => {
  it('renders the real referral code entry on the details step', () => {
    render(
      <AddBusinessPersonaDialog
        open
        onClose={jest.fn()}
        onSubmit={jest.fn()}
        defaultFirstName="Samuel"
        countryCode="CM"
      />
    );

    expect(
      screen.getByText('Enter the code of the agent who referred you to Rendasua')
    ).toBeTruthy();
  });

  it('captures restaurant, commission model, and working hours and passes them in submit payload', () => {
    const onSubmit = jest.fn();
    render(
      <AddBusinessPersonaDialog
        open
        onClose={jest.fn()}
        onSubmit={onSubmit}
        defaultFirstName="Samuel"
        countryCode="CM"
      />
    );

    // Step 1: Details
    fireEvent.change(screen.getByLabelText('Business name'), {
      target: { value: 'Chez Samuel' },
    });
    fireEvent.click(screen.getByTestId('add-business-persona-next'));

    // Step 2: Restaurant
    fireEvent.click(screen.getByTestId('restaurant-option-yes'));
    fireEvent.click(screen.getByTestId('add-business-persona-next'));

    // Step 3: Commission model
    fireEvent.click(screen.getByTestId('commission-setup-option-included_in_price'));
    fireEvent.click(screen.getByTestId('add-business-persona-next'));

    // Step 4: Working hours
    fireEvent.click(screen.getByTestId('working-hours-option-every_day'));
    fireEvent.click(screen.getByTestId('add-business-persona-submit'));

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith({
      name: 'Chez Samuel',
      main_interest: 'sell_items',
      is_restaurant: true,
      commission_pricing_mode: 'included_in_price',
      operating_hours: WORKING_HOURS_PRESET_EVERY_DAY,
    });
  });

  it('omits operating_hours when Set later is clicked', () => {
    const onSubmit = jest.fn();
    render(
      <AddBusinessPersonaDialog
        open
        onClose={jest.fn()}
        onSubmit={onSubmit}
        defaultFirstName="Samuel"
        countryCode="CA"
      />
    );

    fireEvent.click(screen.getByTestId('add-business-persona-next'));
    fireEvent.click(screen.getByTestId('restaurant-option-no'));
    fireEvent.click(screen.getByTestId('add-business-persona-next'));
    fireEvent.click(screen.getByTestId('add-business-persona-next'));
    fireEvent.click(screen.getByTestId('add-business-persona-skip-hours'));

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith({
      name: "Samuel's Business",
      main_interest: 'sell_items',
      is_restaurant: false,
      commission_pricing_mode: 'included_in_price',
    });
  });
});

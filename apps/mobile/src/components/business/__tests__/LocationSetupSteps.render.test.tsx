import React from 'react';
import { fireEvent, screen } from '@testing-library/react-native';
import { renderWithProviders } from '../../../__tests__/test-utils';
import { ThemeProvider } from '../../../contexts/ThemeContext';
import { RestaurantSetupStep } from '../location-setup/RestaurantSetupStep';
import { CommissionModelSetupStep } from '../location-setup/CommissionModelSetupStep';
import { WorkingHoursSetupStep } from '../location-setup/WorkingHoursSetupStep';
import { NewLocationReviewStep } from '../location-setup/NewLocationReviewStep';
import { PRESET_MON_SAT_HOURS } from '../../../utils/locationSetupHelpers';

async function wrap(ui: React.ReactElement) {
  return renderWithProviders(<ThemeProvider>{ui}</ThemeProvider>);
}

describe('LocationSetupSteps', () => {
  it('RestaurantSetupStep displays live rates and toggles Yes/No', async () => {
    const onChange = jest.fn();
    await wrap(
      <RestaurantSetupStep
        value={null}
        onChange={onChange}
        itemCommissionPercent={7}
        restaurantCommissionPercent={5}
        countryName="Cameroon"
      />
    );

    expect(screen.getByText('5%')).toBeTruthy();
    expect(screen.getByText('7%')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('setup-restaurant-yes'));
    expect(onChange).toHaveBeenCalledWith(true);
    await fireEvent.press(screen.getByTestId('setup-restaurant-no'));
    expect(onChange).toHaveBeenCalledWith(false);
  });

  it('CommissionModelSetupStep shows live rate pill, primary prefill, and Change link without service fee', async () => {
    const onChange = jest.fn();
    const onPressChangeRestaurant = jest.fn();
    await wrap(
      <CommissionModelSetupStep
        value="added_to_price"
        onChange={onChange}
        isRestaurant
        commissionPercent={5}
        currency="XAF"
        countryName="Cameroon"
        prefilledFromPrimaryName="Maison Awa - Akwa"
        onPressChangeRestaurant={onPressChangeRestaurant}
      />
    );

    expect(screen.getByTestId('commission-primary-prefill-banner')).toBeTruthy();
    expect(screen.getByTestId('commission-rate-pill')).toBeTruthy();
    expect(screen.queryByText(/service fee/i)).toBeNull();

    await fireEvent.press(screen.getByTestId('setup-commission-included'));
    expect(onChange).toHaveBeenCalledWith('included_in_price');

    await fireEvent.press(screen.getByTestId('commission-change-restaurant'));
    expect(onPressChangeRestaurant).toHaveBeenCalledTimes(1);
  });

  it('WorkingHoursSetupStep shows primary option only when primaryConfirmedHours is provided', async () => {
    const onChangeMode = jest.fn();
    const onChangeCustomHours = jest.fn();

    const { rerender } = await wrap(
      <WorkingHoursSetupStep
        mode="mon_sat"
        onChangeMode={onChangeMode}
        customHours={PRESET_MON_SAT_HOURS}
        onChangeCustomHours={onChangeCustomHours}
        isRestaurant={false}
        primaryLocationName="Maison Awa - Akwa"
        primaryConfirmedHours={null}
      />
    );

    expect(screen.queryByTestId('setup-hours-primary')).toBeNull();
    expect(screen.queryByTestId('setup-hours-restaurant-note')).toBeNull();

    await rerender(
      <ThemeProvider>
        <WorkingHoursSetupStep
          mode="primary"
          onChangeMode={onChangeMode}
          customHours={PRESET_MON_SAT_HOURS}
          onChangeCustomHours={onChangeCustomHours}
          isRestaurant
          primaryLocationName="Maison Awa - Akwa"
          primaryConfirmedHours={{
            monday: { open: '10:00', close: '20:00' },
            sunday: { closed: true },
          }}
        />
      </ThemeProvider>
    );

    expect(screen.getByTestId('setup-hours-primary')).toBeTruthy();
    expect(screen.getByTestId('setup-hours-restaurant-note')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('setup-hours-every-day'));
    expect(onChangeMode).toHaveBeenCalledWith('every_day');
  });

  it('NewLocationReviewStep renders all summary rows and wires Edit links', async () => {
    const onEditStep = jest.fn();
    await wrap(
      <NewLocationReviewStep
        locationName="Maison Awa - Bonapriso"
        addressSummary="Rue Njo-Njo, Douala, CM"
        isRestaurant
        commissionPercent={5}
        commissionPricingMode="included_in_price"
        currency="XAF"
        workingHoursMode="skip"
        resolvedHours={undefined}
        primaryLocationName="Maison Awa - Akwa"
        onEditStep={onEditStep}
      />
    );

    expect(screen.getByText('Maison Awa - Bonapriso')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('review-edit-details'));
    await fireEvent.press(screen.getByTestId('review-edit-restaurant'));
    await fireEvent.press(screen.getByTestId('review-edit-commissionModel'));
    await fireEvent.press(screen.getByTestId('review-edit-workingHours'));

    expect(onEditStep).toHaveBeenNthCalledWith(1, 'details');
    expect(onEditStep).toHaveBeenNthCalledWith(2, 'restaurant');
    expect(onEditStep).toHaveBeenNthCalledWith(3, 'commissionModel');
    expect(onEditStep).toHaveBeenNthCalledWith(4, 'workingHours');
  });
});

import React from 'react';
import { fireEvent, screen } from '@testing-library/react-native';
import { renderWithProviders } from '../../../__tests__/test-utils';
import { ThemeProvider } from '../../../contexts/ThemeContext';
import i18n from '../../../i18n';
import { BoostAreaSelector, type BoostAreaSelectorProps } from './BoostAreaSelector';

async function renderSelector(overrides: Partial<BoostAreaSelectorProps> = {}) {
  const props: BoostAreaSelectorProps = {
    mode: 'area',
    onModeChange: jest.fn(),
    locationName: 'Chez X',
    locationCity: 'Douala',
    radius: 10,
    onRadiusChange: jest.fn(),
    canBoostLocation: true,
    countryCode: 'CM',
    cities: ['Bafoussam', 'Douala', 'Yaoundé'],
    citiesLoading: false,
    selectedCity: 'Douala',
    onCityChange: jest.fn(),
    ...overrides,
  };
  await renderWithProviders(
    <ThemeProvider>
      <BoostAreaSelector {...props} />
    </ThemeProvider>
  );
  return { props };
}

describe('BoostAreaSelector (mobile)', () => {
  afterEach(() => void i18n.changeLanguage('en'));

  it('shows radius options in area mode and switches to whole city on press', async () => {
    const { props } = await renderSelector({ mode: 'area' });
    expect(screen.getByTestId('boost-radius-10')).toBeTruthy();
    expect(screen.queryByTestId('boost-city-search')).toBeNull();
    await fireEvent.press(screen.getByTestId('boost-mode-city'));
    expect(props.onModeChange).toHaveBeenCalledWith('city');
  });

  it('hides radius options, filters cities accent-insensitively, and selects a city in whole-city mode', async () => {
    const { props } = await renderSelector({ mode: 'city', selectedCity: 'Douala' });
    expect(screen.getByTestId('boost-city-summary')).toBeTruthy();
    expect(screen.queryByTestId('boost-radius-10')).toBeNull();
    await fireEvent.changeText(screen.getByTestId('boost-city-search'), 'yaounde');
    expect(screen.queryByTestId('boost-city-option-Douala')).toBeNull();
    await fireEvent.press(screen.getByTestId('boost-city-option-Yaoundé'));
    expect(props.onCityChange).toHaveBeenCalledWith('Yaoundé');
  });

  it('shows missing-country message when countryCode is null', async () => {
    await renderSelector({ mode: 'city', countryCode: null, selectedCity: null });
    expect(screen.getByTestId('boost-city-no-country')).toBeTruthy();
    expect(screen.queryByTestId('boost-city-search')).toBeNull();
  });
});

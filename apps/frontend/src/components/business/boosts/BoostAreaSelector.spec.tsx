import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { BoostAreaSelector, type BoostAreaSelectorProps } from './BoostAreaSelector';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_key: string, defaultValue?: string, opts?: Record<string, unknown>) => {
      let out = defaultValue ?? _key;
      if (opts) {
        for (const [k, v] of Object.entries(opts)) {
          out = out.split('{{' + k + '}}').join(String(v));
        }
      }
      return out;
    },
  }),
}));

function renderSelector(overrides: Partial<BoostAreaSelectorProps> = {}) {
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
  return { ...render(<BoostAreaSelector {...props} />), props };
}

describe('BoostAreaSelector (web)', () => {
  it('shows radius options in area mode and hides city picker', () => {
    renderSelector({ mode: 'area' });
    expect(screen.getByTestId('boost-radius-10')).toBeTruthy();
    expect(screen.queryByTestId('boost-city-input')).toBeNull();
  });

  it('switches modes when Whole city is clicked', () => {
    const { props } = renderSelector({ mode: 'area' });
    fireEvent.click(screen.getByTestId('boost-mode-city'));
    expect(props.onModeChange).toHaveBeenCalledWith('city');
  });

  it('hides radius options and shows whole-city summary and city picker in city mode', () => {
    renderSelector({ mode: 'city', selectedCity: 'Yaoundé' });
    expect(screen.queryByTestId('boost-radius-10')).toBeNull();
    expect(screen.getByTestId('boost-city-summary').textContent).toContain('Whole city · Yaoundé');
    expect(screen.getByTestId('boost-city-input')).toBeTruthy();
  });

  it('shows warning when merchant country is missing in city mode', () => {
    renderSelector({ mode: 'city', countryCode: null, selectedCity: null });
    expect(screen.getByTestId('boost-city-no-country')).toBeTruthy();
    expect(screen.queryByTestId('boost-city-input')).toBeNull();
  });
});

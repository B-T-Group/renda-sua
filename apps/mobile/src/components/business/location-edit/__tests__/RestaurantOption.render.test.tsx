import React from 'react';
import { fireEvent, screen } from '@testing-library/react-native';
import { renderWithProviders } from '../../../../__tests__/test-utils';
import { ThemeProvider } from '../../../../contexts/ThemeContext';
import i18n from '../../../../i18n';

const mockSave = jest.fn(async () => true);
let mockSettings: { is_restaurant: boolean; cuisine_label: string | null } | null = null;

jest.mock('../../../../hooks/business/useLocationRestaurant', () => ({
  useLocationRestaurant: () => ({
    settings: mockSettings,
    loading: false,
    saving: false,
    error: null,
    save: mockSave,
  }),
}));

import { RestaurantOption } from '../RestaurantOption';

async function wrap() {
  return renderWithProviders(
    <ThemeProvider>
      <RestaurantOption locationId="loc-1" />
    </ThemeProvider>
  );
}

describe('RestaurantOption', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en');
    mockSave.mockClear();
  });

  it('is hidden when the viewer cannot read the setting (not the owner)', async () => {
    mockSettings = null;
    await wrap();
    expect(screen.queryByTestId('location-restaurant-option')).toBeNull();
  });

  it('turns the restaurant setting on', async () => {
    mockSettings = { is_restaurant: false, cuisine_label: null };
    await wrap();
    expect(screen.getByText('This location is a restaurant')).toBeTruthy();
    expect(screen.queryByTestId('location-restaurant-cuisine')).toBeNull();
    await fireEvent.press(screen.getByTestId('location-restaurant-toggle'));
    expect(mockSave).toHaveBeenCalledWith({ is_restaurant: true });
  });

  it('edits the cuisine when on', async () => {
    mockSettings = { is_restaurant: true, cuisine_label: 'Grill' };
    await wrap();
    expect(screen.getByText('✓ Shown in Food as a restaurant')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('location-restaurant-cuisine'), 'Cameroonian · Grill');
    await fireEvent.press(screen.getByText('Save cuisine'));
    expect(mockSave).toHaveBeenCalledWith({ cuisine_label: 'Cameroonian · Grill' });
  });
});

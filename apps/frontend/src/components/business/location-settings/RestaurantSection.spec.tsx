import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { BusinessLocation } from '../../../hooks/useBusinessLocations';
import RestaurantSection from './RestaurantSection';
import { LocationSectionActions } from './sectionTypes';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, defaultValue?: string) => (typeof defaultValue === 'string' ? defaultValue : key),
  }),
}));
jest.mock('notistack', () => ({ useSnackbar: () => ({ enqueueSnackbar: jest.fn() }) }));

const mockState = { is_restaurant: false, cuisine_label: null as string | null };
jest.mock('../../../hooks/useLocationRestaurantSettings', () => ({
  CUISINE_LABEL_MAX_LENGTH: 60,
  useLocationRestaurantSettings: () => {
    const [settings, setSettings] = require('react').useState(null);
    require('react').useEffect(() => setSettings({ ...mockState }), []);
    return { settings, setSettings, loading: settings === null, failed: false, reload: jest.fn() };
  },
}));

const location = { id: 'loc-1', name: 'Akwa', is_active: true, is_primary: true, location_type: 'store', created_at: '', updated_at: '' } as BusinessLocation;

function props(over: Partial<LocationSectionActions> = {}): LocationSectionActions {
  return {
    location,
    locations: [location],
    isStripeRail: false,
    railLoading: false,
    isOwnBusiness: true,
    updateLocation: jest.fn().mockResolvedValue({}),
    deleteLocation: jest.fn(),
    onManageItems: jest.fn(),
    ...over,
  };
}

describe('RestaurantSection', () => {
  beforeEach(() => {
    mockState.is_restaurant = false;
    mockState.cuisine_label = null;
  });

  it('lets the owner mark the location as a restaurant with an optional cuisine', async () => {
    const p = props();
    render(<RestaurantSection {...p} />);
    const box = await screen.findByRole('checkbox', { name: /This location is a restaurant/ });
    expect((box as HTMLInputElement).checked).toBe(false);
    expect(screen.queryByLabelText(/Cuisine or style/)).toBeNull();
    fireEvent.click(box);
    fireEvent.change(screen.getByLabelText(/Cuisine or style/), { target: { value: '  Cameroonian · Grill ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(p.updateLocation).toHaveBeenCalledWith('loc-1', {
        is_restaurant: true,
        cuisine_label: 'Cameroonian · Grill',
      })
    );
  });

  it('shows the saved state and disables the checkbox for non-owners', async () => {
    mockState.is_restaurant = true;
    mockState.cuisine_label = 'Grill';
    render(<RestaurantSection {...props({ isOwnBusiness: false })} />);
    const box = await screen.findByRole('checkbox', { name: /This location is a restaurant/ });
    expect((box as HTMLInputElement).checked).toBe(true);
    expect((box as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByText(/Shown in Food as a restaurant/)).toBeTruthy();
    expect(screen.getByText('Only the business owner can change this.')).toBeTruthy();
  });
});

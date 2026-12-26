import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import type { BusinessLocation } from '../../hooks/useBusinessLocations';
import LocationModal from './LocationModal';
import { WORKING_HOURS_PRESET_MON_SAT } from './location-setup';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_key: string, fallback?: string, opts?: Record<string, unknown>) => {
      if (!fallback) return _key;
      if (!opts) return fallback;
      return Object.entries(opts).reduce(
        (acc, [k, v]) => acc.replace(new RegExp(`\\{\\{${k}\\}\\}`, 'g'), String(v)),
        fallback
      );
    },
    i18n: { language: 'en' },
  }),
}));

const mockedUseUserProfileContext = jest.fn();
jest.mock('../../contexts/UserProfileContext', () => ({
  useUserProfileContext: () => mockedUseUserProfileContext(),
}));

jest.mock('../../hooks/useIsStripeRail', () => ({
  useIsStripeRail: () => ({ isStripeRail: true, loading: false }),
}));

jest.mock('../../hooks/useMobilePaymentPhones', () => ({
  useMobilePaymentPhones: () => ({ phones: [], fetchPhones: jest.fn() }),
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

jest.mock('../../utils/countryStateCityLoader', () => ({
  getCountryStateCity: async () => ({
    State: {
      getStateByCodeAndCountry: (code: string) => ({ name: code }),
    },
  }),
}));

const PROFILE_WITH_ADDRESS = {
  profile: {
    addresses: [
      {
        id: 'addr-profile',
        address_line_1: '123 Main St',
        address_line_2: 'Suite 4',
        city: 'Montreal',
        state: 'QC',
        postal_code: 'H1A 1A1',
        country: 'CA',
        is_primary: true,
        address_type: 'business',
      },
    ],
  },
};

function makePrimaryLocation(overrides: Partial<BusinessLocation> = {}): BusinessLocation {
  return {
    id: 'loc-primary',
    name: 'Maison Awa – Akwa',
    address: {
      id: 'addr-1',
      address_line_1: 'Rue Akwa',
      city: 'Douala',
      state: 'Littoral',
      postal_code: '',
      country: 'CM',
    },
    is_active: true,
    is_primary: true,
    location_type: 'store',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    commission_pricing_mode: 'included_in_price',
    hours_confirmed: true,
    operating_hours: {
      monday: { open: '10:00', close: '20:00' },
      tuesday: { open: '10:00', close: '20:00' },
      wednesday: { open: '10:00', close: '20:00' },
      thursday: { open: '10:00', close: '20:00' },
      friday: { open: '10:00', close: '20:00' },
      saturday: { open: '10:00', close: '15:00' },
      sunday: { closed: true },
    },
    ...overrides,
  };
}

describe('LocationModal', () => {
  beforeEach(() => {
    mockedUseUserProfileContext.mockReturnValue({ profile: null });
  });

  it('keeps kind of place aligned with DB enum and validates details step before advancing', async () => {
    const onSave = jest.fn().mockResolvedValue(undefined);
    render(<LocationModal open onClose={jest.fn()} onSave={onSave} />);
    fireEvent.mouseDown(screen.getByLabelText('Kind of place'));
    expect(screen.queryByRole('option', { name: 'Showroom' })).not.toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Pickup point' })).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'Escape' });
    fireEvent.click(screen.getByTestId('location-modal-next'));
    expect(await screen.findByText('Enter a name.')).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('prefills commission mode and confirmed primary hours, supports Review + Edit, and submits atomically', async () => {
    const onSave = jest.fn().mockResolvedValue(undefined);
    mockedUseUserProfileContext.mockReturnValue(PROFILE_WITH_ADDRESS);
    const primary = makePrimaryLocation();

    render(
      <LocationModal
        open
        onClose={jest.fn()}
        onSave={onSave}
        existingLocations={[primary]}
      />
    );

    // Step 1: Details
    fireEvent.change(screen.getByRole('textbox', { name: /Location name/ }), {
      target: { value: 'Maison Awa – Bonapriso' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Use my business address' }));
    fireEvent.click(screen.getByTestId('location-modal-next'));

    // Step 2: Restaurant (must choose explicitly)
    fireEvent.click(screen.getByTestId('location-modal-next'));
    expect(await screen.findByText('Please choose Yes or No.')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('restaurant-option-yes'));
    fireEvent.click(screen.getByTestId('location-modal-next'));

    // Step 3: Commission model prefilled from primary location ('included_in_price')
    expect(screen.getByTestId('commission-prefill-banner')).toBeInTheDocument();
    const includedRadio = screen.getByTestId('commission-setup-radio-included_in_price') as HTMLInputElement;
    expect(includedRadio.checked).toBe(true);
    fireEvent.click(screen.getByTestId('location-modal-next'));

    // Step 4: Working hours prefilled with "Same as primary location" since hours_confirmed === true
    expect(screen.getByTestId('hours-prefill-banner')).toBeInTheDocument();
    expect(screen.getByTestId('working-hours-option-same_as_primary')).toBeInTheDocument();
    expect(screen.getByTestId('working-hours-restaurant-note')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('location-modal-review-btn'));

    // Step 5: Review + Edit link jumps back
    expect(screen.getByTestId('location-review-step')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('review-edit-hours'));
    expect(screen.getByTestId('working-hours-setup-step')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('location-modal-review-btn'));

    // Create location atomically
    fireEvent.click(screen.getByTestId('location-modal-create-btn'));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));

    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Maison Awa – Bonapriso',
        is_restaurant: true,
        commission_pricing_mode: 'included_in_price',
        operating_hours: primary.operating_hours,
        address: {
          address_line_1: '123 Main St',
          address_line_2: 'Suite 4',
          city: 'Montreal',
          state: 'QC',
          postal_code: 'H1A 1A1',
          country: 'CA',
          instructions: '',
        },
      })
    );
    expect(onSave.mock.calls[0][0].address_id).toBeUndefined();
  });

  it('does NOT prefill hours from an unconfirmed primary location and omits operating_hours on Set later', async () => {
    const onSave = jest.fn().mockResolvedValue(undefined);
    mockedUseUserProfileContext.mockReturnValue(PROFILE_WITH_ADDRESS);
    const unconfirmedPrimary = makePrimaryLocation({
      hours_confirmed: false,
      commission_pricing_mode: 'added_to_price',
    });

    render(
      <LocationModal
        open
        onClose={jest.fn()}
        onSave={onSave}
        existingLocations={[unconfirmedPrimary]}
      />
    );

    // Step 1
    fireEvent.change(screen.getByRole('textbox', { name: /Location name/ }), {
      target: { value: 'Akwa shop' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Use my business address' }));
    fireEvent.click(screen.getByTestId('location-modal-next'));

    // Step 2: Retail (No)
    fireEvent.click(screen.getByTestId('restaurant-option-no'));
    fireEvent.click(screen.getByTestId('location-modal-next'));

    // Step 3: Commission model
    fireEvent.click(screen.getByTestId('location-modal-next'));

    // Step 4: Working hours should NOT show Same as primary location
    expect(screen.queryByTestId('working-hours-option-same_as_primary')).not.toBeInTheDocument();
    expect(screen.queryByTestId('hours-prefill-banner')).not.toBeInTheDocument();

    // Tap Set later → jumps to Review with operating_hours omitted
    fireEvent.click(screen.getByTestId('location-modal-skip-hours'));
    expect(screen.getByTestId('location-review-step')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('location-modal-create-btn'));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Akwa shop',
        is_restaurant: false,
        commission_pricing_mode: 'added_to_price',
      })
    );
    expect(onSave.mock.calls[0][0].operating_hours).toBeUndefined();
    expect(WORKING_HOURS_PRESET_MON_SAT.sunday).toEqual({ closed: true });
  });
});

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { useUserProfileContext } from '../../contexts/UserProfileContext';
import LocationModal from './LocationModal';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, defaultValue?: string) =>
      typeof defaultValue === 'string' ? defaultValue : key,
  }),
}));

jest.mock('../../hooks/useIsStripeRail', () => ({
  useIsStripeRail: () => ({ isStripeRail: false, loading: false }),
}));

jest.mock('../../hooks/useMobilePaymentPhones', () => ({
  useMobilePaymentPhones: () => ({ phones: [], fetchPhones: jest.fn() }),
}));

jest.mock('../../contexts/UserProfileContext', () => ({
  useUserProfileContext: jest.fn(() => ({ profile: { addresses: [] } })),
}));

jest.mock('../../utils/countryStateCityLoader', () => ({
  getCountryStateCity: async () => ({
    State: { getStateByCodeAndCountry: () => ({ name: 'Quebec' }) },
  }),
}));

jest.mock('../dialogs/AddressDialog', () => () => null);
jest.mock('../dialogs/MobilePaymentPhoneVerifyModal', () => ({
  MobilePaymentPhoneVerifyModal: () => null,
}));

const mockedUseUserProfileContext = useUserProfileContext as jest.Mock;

describe('LocationModal', () => {
  beforeEach(() => {
    mockedUseUserProfileContext.mockReturnValue({ profile: { addresses: [] } });
  });

  it('offers pickup point, not showroom, and requires a name', async () => {
    const onSave = jest.fn();
    render(
      <LocationModal open onClose={jest.fn()} onSave={onSave} />
    );
    fireEvent.mouseDown(screen.getByLabelText('Kind of place'));
    expect(screen.queryByRole('option', { name: 'Showroom' })).not.toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Pickup point' })).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: 'Add location' }));
    expect(await screen.findByText('Enter a name.')).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('copies business profile address fields instead of reusing address_id', async () => {
    const onSave = jest.fn().mockResolvedValue(undefined);
    mockedUseUserProfileContext.mockReturnValue({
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
    });
    render(<LocationModal open onClose={jest.fn()} onSave={onSave} />);
    fireEvent.change(screen.getByRole('textbox', { name: /Location name/ }), {
      target: { value: 'Akwa shop' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Use my business address' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add location' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Akwa shop',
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
});

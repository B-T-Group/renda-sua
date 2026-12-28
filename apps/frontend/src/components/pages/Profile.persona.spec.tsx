import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import Profile from './Profile';

const mockPost = jest.fn();
const mockRefetch = jest.fn();

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, fallback?: unknown) =>
      typeof fallback === 'string' ? fallback : key,
    i18n: { language: 'en' },
  }),
}));

jest.mock('react-router-dom', () => ({
  useNavigate: () => jest.fn(),
  useLocation: () => ({ key: 'default', pathname: '/profile' }),
  Link: ({ children }: { children?: React.ReactNode }) => (
    <a href="/profile">{children}</a>
  ),
}));

jest.mock('../../contexts/UserProfileContext', () => ({
  useUserProfileContext: () => ({
    profile: {
      id: 'user-1',
      first_name: 'Samuel',
      last_name: 'Besong',
      email: 'samuel@example.com',
      phone_number: '+237600000000',
      addresses: [{ country: 'CM', is_primary: true }],
    },
    loading: false,
    error: null,
    successMessage: null,
    errorMessage: null,
    updateProfile: jest.fn(),
    updateProfilePicture: jest.fn(),
    clearMessages: jest.fn(),
    refetch: mockRefetch,
    personas: ['client'],
    userType: 'client',
  }),
}));

jest.mock('../../hooks/useApiClient', () => ({
  useApiClient: () => ({ post: mockPost, patch: jest.fn(), get: jest.fn() }),
}));

jest.mock('../../hooks/useVehicleTypes', () => ({
  useVehicleTypes: () => ({ vehicleTypes: [] }),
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

jest.mock('../../hooks/useAgentReferralLookup', () => ({
  useAgentReferralLookup: () => ({ result: null, loading: false, error: null }),
}));

jest.mock('../../utils/roleIntroStorage', () => ({
  queueRoleIntro: jest.fn(),
}));

// Heavy sections unrelated to adding a business persona.
jest.mock('../common/AccountManager', () => () => null);
jest.mock('../common/AddressManager', () => () => null);
jest.mock('../common/AddressAlert', () => () => null);
jest.mock('../common/AgentReferralCodeCard', () => () => null);
jest.mock('../common/LateReferralCodeCard', () => () => null);
jest.mock('../common/MissingEmailBanner', () => () => null);
jest.mock('../common/MyRatingsSection', () => () => null);
jest.mock('../common/PhoneInput', () => () => null);
jest.mock('../common/ClientMobileMoneyPhoneSection', () => ({
  ClientMobileMoneyPhoneSection: () => null,
}));
jest.mock('../dialogs/MissingEmailDialog', () => () => null);
jest.mock('../dialogs/PhoneVerificationDialog', () => ({
  PhoneVerificationDialog: () => null,
}));
jest.mock('../profile/AgentFocusSettings', () => ({
  AgentFocusSettings: () => null,
}));
jest.mock('../profile/BusinessNameCard', () => ({
  BusinessNameCard: () => null,
}));
jest.mock('../profile/BusinessTaxProfileCard', () => ({
  BusinessTaxProfileCard: () => null,
}));

// AddBusinessPersonaDialog and ReferralCodeEntryButton stay real so a missing
// import or a wrong named/default import fails this test.

describe('Profile add business persona', () => {
  beforeEach(() => {
    mockPost.mockReset();
    mockRefetch.mockReset();
    mockPost.mockResolvedValue({ data: { success: true } });
    mockRefetch.mockResolvedValue(undefined);
  });

  it('renders the profile page without crashing', () => {
    // Regression: Profile rendered <AddBusinessPersonaDialog> without importing it.
    render(<Profile />);
    expect(screen.getByText('Become a business')).toBeTruthy();
  });

  it('opens the business persona dialog and submits the business persona', async () => {
    render(<Profile />);

    fireEvent.click(screen.getByText('Become a business'));
    fireEvent.click(screen.getByText('Continue'));

    fireEvent.change(screen.getByLabelText('Business name'), {
      target: { value: 'Chez Samuel' },
    });
    expect(
      screen.getByText('Enter the code of the agent who referred you to Rendasua')
    ).toBeTruthy();
    fireEvent.click(screen.getByTestId('add-business-persona-next'));
    fireEvent.click(screen.getByTestId('restaurant-option-no'));
    fireEvent.click(screen.getByTestId('add-business-persona-next'));
    fireEvent.click(screen.getByTestId('add-business-persona-next'));
    fireEvent.click(screen.getByTestId('add-business-persona-skip-hours'));

    await waitFor(() =>
      expect(mockPost).toHaveBeenCalledWith('/users/me/personas/business', {
        name: 'Chez Samuel',
        main_interest: 'sell_items',
        is_restaurant: false,
        commission_pricing_mode: 'added_to_price',
      })
    );
    // Regression: the success path called an undefined setBusinessName.
    await waitFor(() => expect(mockRefetch).toHaveBeenCalled());
    await waitFor(() =>
      expect(screen.queryByLabelText('Business name')).toBeNull()
    );
    expect(screen.queryByText('Could not update your account modes.')).toBeNull();
  });

  it('opens the phone verification coming-soon dialog', () => {
    render(<Profile />);
    // The coming-soon phone button only shows while the profile is being edited.
    fireEvent.click(screen.getByText('common.edit'));
    fireEvent.click(screen.getByText('Verify phone number'));
    expect(screen.getByText('Feature coming soon')).toBeTruthy();
  });
});

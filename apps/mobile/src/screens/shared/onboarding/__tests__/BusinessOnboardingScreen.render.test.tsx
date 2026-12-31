import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import BusinessOnboardingScreen from '../BusinessOnboardingScreen';

const mockGetStatus = jest.fn();
const mockSaveActivities = jest.fn();
const mockSaveName = jest.fn();
const mockSaveAddress = jest.fn();
const mockCompleteBusinessOnboarding = jest.fn();
const mockDismissBusinessOnboarding = jest.fn();

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_k: string, fallback?: string) => fallback ?? _k,
    i18n: { language: 'en' },
  }),
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('@/contexts/ThemeContext', () => ({
  useTheme: () => ({
    colors: {
      pageBackground: '#fff',
      surface: '#fff',
      divider: '#ddd',
      primary: { main: '#1976d2' },
      text: { primary: '#111', secondary: '#666' },
      error: { main: '#d32f2f' },
    },
    spacing: { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 },
  }),
}));

jest.mock('@/stores/RootStore', () => {
  const auth = {
    completeBusinessOnboarding: (...args: unknown[]) => mockCompleteBusinessOnboarding(...args),
    dismissBusinessOnboarding: (...args: unknown[]) => mockDismissBusinessOnboarding(...args),
  };
  return { useStore: () => ({ auth }) };
});

jest.mock('@/services/signupDraftService', () => ({
  fetchMobileBusinessOnboardingStatus: () => mockGetStatus(),
  saveMobileBusinessOnboardingActivities: (body: unknown) => mockSaveActivities(body),
  saveMobileBusinessOnboardingName: (body: unknown) => mockSaveName(body),
  saveMobileBusinessOnboardingAddress: (body: unknown) => mockSaveAddress(body),
}));

jest.mock('@/services/supportedCountriesApi', () => ({
  getSupportedCountries: () => Promise.resolve([]),
}));

jest.mock('@/hooks/useAddressFromCurrentLocation', () => ({
  useAddressFromCurrentLocation: () => ({
    detect: jest.fn().mockResolvedValue({ status: 'failed' }),
  }),
}));

jest.mock('@/components/forms/AddressAutocompleteInput', () => ({
  AddressAutocompleteInput: ({
    onChangeText,
    value,
  }: {
    onChangeText: (v: string) => void;
    value: string;
  }) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { TextInput } = require('react-native');
    return (
      <TextInput
        testID="mock-address-street-input"
        value={value}
        onChangeText={onChangeText}
      />
    );
  },
}));

jest.mock('@/components/signup/SignupCountryPicker', () => ({
  SignupCountryPicker: () => null,
  initialSignupCountry: () => 'CM',
}));

describe('BusinessOnboardingScreen (account-first)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('completes single store onboarding and calls completeBusinessOnboarding', async () => {
    mockGetStatus.mockResolvedValueOnce({
      hasBusiness: true,
      businessId: 'b1',
      businessName: '',
      activities: [],
      hasDualLocations: false,
      country: 'CM',
      hasLocations: false,
      locations: [],
      nextStep: 'activities',
      onboardingRequired: true,
    });
    mockSaveActivities.mockResolvedValueOnce({
      success: true,
      businessId: 'b1',
      activities: ['store'],
      hasDualLocations: false,
    });
    mockSaveName.mockResolvedValueOnce({
      success: true,
      businessId: 'b1',
      businessName: 'Douala Shop',
      hasDualLocations: false,
    });
    const created = [
      {
        id: 'loc-1',
        name: 'Douala Shop',
        isRestaurant: false,
        isPrimary: true,
        storeSetupCompleted: false,
        hoursConfirmed: false,
        commissionPricingMode: 'included_in_price',
        address: {
          id: 'a1',
          street: 'Rue de la Joie',
          city: 'Douala',
          region: 'Littoral',
          postalCode: '',
          country: 'CM',
          latitude: null,
          longitude: null,
        },
      },
    ];
    mockSaveAddress.mockResolvedValueOnce({
      success: true,
      alreadyCreated: false,
      businessId: 'b1',
      locations: created,
    });

    const { getByTestId } = await render(<BusinessOnboardingScreen />);
    await waitFor(() => expect(getByTestId('business-onboarding-step-activities')).toBeTruthy());

    await fireEvent.press(getByTestId('onboarding-activity-store'));
    await fireEvent.press(getByTestId('business-onboarding-activities-next'));

    await waitFor(() => expect(getByTestId('business-onboarding-step-name')).toBeTruthy());
    await fireEvent.changeText(getByTestId('business-onboarding-name-input'), 'Douala Shop');
    await fireEvent.press(getByTestId('business-onboarding-name-next'));

    await waitFor(() => expect(getByTestId('business-onboarding-step-address')).toBeTruthy());
    await fireEvent.changeText(getByTestId('mock-address-street-input'), 'Rue de la Joie');
    await fireEvent.changeText(getByTestId('business-onboarding-region-input'), 'Littoral');
    await fireEvent.changeText(getByTestId('business-onboarding-city-input'), 'Douala');
    await fireEvent.press(getByTestId('business-onboarding-address-submit'));

    await waitFor(() => expect(mockCompleteBusinessOnboarding).toHaveBeenCalledWith(created));
  });

  it('completes dual-activity onboarding with one business name creating 2 locations', async () => {
    mockGetStatus.mockResolvedValueOnce({
      hasBusiness: true,
      businessId: 'b2',
      businessName: '',
      activities: [],
      hasDualLocations: false,
      country: 'CM',
      hasLocations: false,
      locations: [],
      nextStep: 'activities',
      onboardingRequired: true,
    });
    mockSaveActivities.mockResolvedValueOnce({
      success: true,
      businessId: 'b2',
      activities: ['store', 'restaurant'],
      hasDualLocations: true,
    });
    mockSaveName.mockResolvedValueOnce({
      success: true,
      businessId: 'b2',
      businessName: 'Chez Maman',
      hasDualLocations: true,
    });
    const dualLocations = [
      { id: 'loc-s', name: 'Chez Maman', isRestaurant: false, isPrimary: true },
      { id: 'loc-r', name: 'Chez Maman', isRestaurant: true, isPrimary: false },
    ];
    mockSaveAddress.mockResolvedValueOnce({
      success: true,
      alreadyCreated: false,
      businessId: 'b2',
      locations: dualLocations,
    });

    const { getByTestId, getByText } = await render(<BusinessOnboardingScreen />);
    await waitFor(() => expect(getByTestId('business-onboarding-step-activities')).toBeTruthy());

    await fireEvent.press(getByTestId('onboarding-activity-store'));
    await fireEvent.press(getByTestId('onboarding-activity-restaurant'));
    for (const id of ['store', 'restaurant']) {
      const card = getByTestId('onboarding-activity-' + id);
      expect(card.props.accessibilityRole).toBe('checkbox');
      expect(card.props.accessibilityState.checked).toBe(true);
    }
    expect(
      getByTestId('onboarding-activity-rentals').props.accessibilityState.checked
    ).toBe(false);
    expect(getByText('You can change this later from home.')).toBeTruthy();
    await fireEvent.press(getByTestId('business-onboarding-activities-next'));

    await waitFor(() => expect(getByTestId('business-onboarding-step-name')).toBeTruthy());
    expect(
      getByText(
        'Both your Store and Restaurant locations will use this name and the same address.'
      )
    ).toBeTruthy();

    await fireEvent.changeText(getByTestId('business-onboarding-name-input'), 'Chez Maman');
    await fireEvent.press(getByTestId('business-onboarding-name-next'));

    await waitFor(() => expect(getByTestId('business-onboarding-step-address')).toBeTruthy());
    await fireEvent.changeText(getByTestId('mock-address-street-input'), 'Avenue Kennedy');
    await fireEvent.changeText(getByTestId('business-onboarding-region-input'), 'Centre');
    await fireEvent.changeText(getByTestId('business-onboarding-city-input'), 'Yaounde');
    await fireEvent.press(getByTestId('business-onboarding-address-submit'));

    await waitFor(() =>
      expect(mockCompleteBusinessOnboarding).toHaveBeenCalledWith(dualLocations)
    );
  });

  it('resumes at address step after drop-off and stays on step when save fails', async () => {
    mockGetStatus.mockResolvedValueOnce({
      hasBusiness: true,
      businessId: 'b3',
      businessName: 'Resume Cafe',
      activities: ['restaurant'],
      hasDualLocations: false,
      country: 'CM',
      hasLocations: false,
      locations: [],
      nextStep: 'address',
      onboardingRequired: true,
    });
    mockSaveAddress.mockRejectedValueOnce(new Error('Network error'));

    const { getByTestId, getByText } = await render(<BusinessOnboardingScreen />);
    await waitFor(() => expect(getByTestId('business-onboarding-step-address')).toBeTruthy());

    await fireEvent.changeText(getByTestId('mock-address-street-input'), 'Rue 2');
    await fireEvent.changeText(getByTestId('business-onboarding-region-input'), 'Littoral');
    await fireEvent.changeText(getByTestId('business-onboarding-city-input'), 'Douala');
    await fireEvent.press(getByTestId('business-onboarding-address-submit'));

    await waitFor(() => expect(getByTestId('business-onboarding-error')).toBeTruthy());
    expect(getByText('Network error')).toBeTruthy();
    expect(mockCompleteBusinessOnboarding).not.toHaveBeenCalled();
  });

  it('dismisses onboarding immediately when existing business already has locations', async () => {
    mockGetStatus.mockResolvedValueOnce({
      hasBusiness: true,
      businessId: 'b4',
      businessName: 'Existing Store',
      activities: ['store'],
      hasDualLocations: false,
      country: 'CM',
      hasLocations: true,
      locations: [],
      nextStep: 'done',
      onboardingRequired: false,
    });

    await render(<BusinessOnboardingScreen />);
    await waitFor(() => expect(mockDismissBusinessOnboarding).toHaveBeenCalledTimes(1));
  });
});

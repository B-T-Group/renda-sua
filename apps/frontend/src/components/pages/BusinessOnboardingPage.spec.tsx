import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { BusinessOnboardingPage } from './BusinessOnboardingPage';
import { FinishStoreSetupBanner } from '../business/location-setup/FinishStoreSetupDialog';

const mockGetStatus = jest.fn();
const mockSaveActivities = jest.fn();
const mockSaveName = jest.fn();
const mockSaveAddress = jest.fn();

const stableApiClient = {};
jest.mock('../../hooks/useApiClient', () => ({
  useApiClient: () => stableApiClient,
}));

jest.mock('../../contexts/UserProfileContext', () => ({
  useOptionalUserProfileContext: () => ({ refetch: jest.fn().mockResolvedValue(undefined) }),
}));
jest.mock('../../contexts/MarketContext', () => ({
  useMarket: () => ({ selectedMarket: { countryCode: 'CM', name: 'Cameroon' } }),
}));

jest.mock('../../utils/signupDraftApi', () => ({
  fetchBusinessOnboardingStatus: (...args: unknown[]) => mockGetStatus(...args),
  saveBusinessOnboardingActivities: (...args: unknown[]) => mockSaveActivities(...args),
  saveBusinessOnboardingName: (...args: unknown[]) => mockSaveName(...args),
  saveBusinessOnboardingAddress: (...args: unknown[]) => mockSaveAddress(...args),
}));

jest.mock('../signup/presignup/PreSignupAddressStep', () => ({
  PreSignupAddressStep: ({
    onChange,
  }: {
    onChange: (next: { street: string; city: string; region: string }) => void;
  }) => (
    <button
      type="button"
      data-testid="mock-fill-address"
      onClick={() =>
        onChange({ street: 'Rue de la Joie', city: 'Douala', region: 'Littoral' })
      }
    >
      Fill address
    </button>
  ),
}));

function renderOnboarding() {
  return render(
    <MemoryRouter initialEntries={['/onboarding/business']}>
      <Routes>
        <Route path="/onboarding/business" element={<BusinessOnboardingPage />} />
        <Route path="/app" element={<div data-testid="app-home">App Home</div>} />
      </Routes>
    </MemoryRouter>
  );
}

describe('BusinessOnboardingPage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('completes single store onboarding and shows "Your store is ready" with Store badge', async () => {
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
    mockSaveAddress.mockResolvedValueOnce({
      success: true,
      alreadyCreated: false,
      businessId: 'b1',
      locations: [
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
      ],
    });

    renderOnboarding();
    await waitFor(() =>
      expect(screen.getByTestId('business-onboarding-step-activities')).toBeTruthy()
    );

    fireEvent.click(screen.getByTestId('onboarding-activity-store'));
    fireEvent.click(screen.getByTestId('business-onboarding-activities-next'));

    await waitFor(() =>
      expect(screen.getByTestId('business-onboarding-step-name')).toBeTruthy()
    );
    fireEvent.change(screen.getByTestId('business-onboarding-name-input'), {
      target: { value: 'Douala Shop' },
    });
    fireEvent.click(screen.getByTestId('business-onboarding-name-next'));

    await waitFor(() =>
      expect(screen.getByTestId('business-onboarding-step-address')).toBeTruthy()
    );
    fireEvent.click(screen.getByTestId('mock-fill-address'));
    fireEvent.click(screen.getByTestId('business-onboarding-address-submit'));

    await waitFor(() =>
      expect(screen.getByTestId('business-onboarding-success')).toBeTruthy()
    );
    expect(screen.getByText('Your store is ready')).toBeTruthy();
    expect(screen.getByTestId('onboarding-created-location-store')).toBeTruthy();
    expect(screen.getByText('Store')).toBeTruthy();
  });

  it('completes dual-activity onboarding with one business name and shows "Your stores are ready" with Store + Restaurant badges', async () => {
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
    mockSaveAddress.mockResolvedValueOnce({
      success: true,
      alreadyCreated: false,
      businessId: 'b2',
      locations: [
        {
          id: 'loc-s',
          name: 'Chez Maman',
          isRestaurant: false,
          isPrimary: true,
          storeSetupCompleted: false,
          hoursConfirmed: false,
          commissionPricingMode: 'included_in_price',
          address: {
            id: 'a-s',
            street: 'Rue de la Joie',
            city: 'Douala',
            region: 'Littoral',
            postalCode: '',
            country: 'CM',
            latitude: null,
            longitude: null,
          },
        },
        {
          id: 'loc-r',
          name: 'Chez Maman',
          isRestaurant: true,
          isPrimary: false,
          storeSetupCompleted: false,
          hoursConfirmed: false,
          commissionPricingMode: 'included_in_price',
          address: {
            id: 'a-r',
            street: 'Rue de la Joie',
            city: 'Douala',
            region: 'Littoral',
            postalCode: '',
            country: 'CM',
            latitude: null,
            longitude: null,
          },
        },
      ],
    });

    renderOnboarding();
    await waitFor(() =>
      expect(screen.getByTestId('business-onboarding-step-activities')).toBeTruthy()
    );

    fireEvent.click(screen.getByTestId('onboarding-activity-store'));
    fireEvent.click(screen.getByTestId('onboarding-activity-restaurant'));
    fireEvent.click(screen.getByTestId('business-onboarding-activities-next'));

    await waitFor(() =>
      expect(screen.getByTestId('business-onboarding-step-name')).toBeTruthy()
    );
    expect(
      screen.getByText(
        'Both your Store and Restaurant locations will use this name and the same address.'
      )
    ).toBeTruthy();

    fireEvent.change(screen.getByTestId('business-onboarding-name-input'), {
      target: { value: 'Chez Maman' },
    });
    fireEvent.click(screen.getByTestId('business-onboarding-name-next'));

    await waitFor(() =>
      expect(screen.getByTestId('business-onboarding-step-address')).toBeTruthy()
    );
    fireEvent.click(screen.getByTestId('mock-fill-address'));
    fireEvent.click(screen.getByTestId('business-onboarding-address-submit'));

    await waitFor(() =>
      expect(screen.getByTestId('business-onboarding-success')).toBeTruthy()
    );
    expect(screen.getByText('Your stores are ready')).toBeTruthy();
    expect(screen.getByTestId('onboarding-created-location-store')).toBeTruthy();
    expect(screen.getByTestId('onboarding-created-location-restaurant')).toBeTruthy();
    expect(screen.getByText('Store')).toBeTruthy();
    expect(screen.getByText('Restaurant')).toBeTruthy();
  });

  it('resumes at the address step after drop-off and stays on step when save fails', async () => {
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
    mockSaveAddress.mockRejectedValueOnce(new Error('Network failure'));

    renderOnboarding();
    await waitFor(() =>
      expect(screen.getByTestId('business-onboarding-step-address')).toBeTruthy()
    );

    fireEvent.click(screen.getByTestId('mock-fill-address'));
    fireEvent.click(screen.getByTestId('business-onboarding-address-submit'));

    await waitFor(() =>
      expect(screen.getByTestId('business-onboarding-error')).toBeTruthy()
    );
    expect(screen.getByText('Network failure')).toBeTruthy();
    expect(screen.queryByTestId('business-onboarding-success')).toBeNull();
  });

  it('redirects immediately to /app if business already has locations', async () => {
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

    renderOnboarding();
    await waitFor(() => expect(screen.getByTestId('app-home')).toBeTruthy());
  });

  it('renders the Add your store address recovery card when missingLocation is true', () => {
    const onAdd = jest.fn();
    render(
      <FinishStoreSetupBanner
        status={{
          completed: false,
          hasLocations: false,
          missingLocation: true,
          locationId: null,
          locationName: null,
          needsRestaurantChoice: false,
          isRestaurant: false,
          commissionPricingMode: 'included_in_price',
          hoursConfirmed: false,
          signupActivities: null,
          country: 'CM',
          locations: [],
        }}
        onOpen={jest.fn()}
        onAddAddress={onAdd}
      />
    );
    expect(screen.getByTestId('add-store-address-recovery-card')).toBeTruthy();
    fireEvent.click(screen.getByTestId('add-store-address-cta'));
    expect(onAdd).toHaveBeenCalledTimes(1);
  });
});

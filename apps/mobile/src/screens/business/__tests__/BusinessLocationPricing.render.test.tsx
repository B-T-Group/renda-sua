import React, { useState } from 'react';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { renderWithProviders } from '../../../__tests__/test-utils';
import { ThemeProvider } from '../../../contexts/ThemeContext';
import i18n from '../../../i18n';
import BusinessLocationDetailScreen from '../BusinessLocationDetailScreen';
import BusinessLocationSectionScreen from '../BusinessLocationSectionScreen';
import {
  invalidateLocationsCache,
  readLocationsCache,
  writeLocationsCache,
} from '../../../utils/locationsListCache';
import type { BusinessLocation } from '../../../types/business/locations';

const mockLocation: BusinessLocation = {
  id: 'loc-1',
  name: 'Akwa',
  is_active: true,
  is_primary: true,
  location_type: 'store',
  address: { address_line_1: 'Rue 1', city: 'Douala', state: '', postal_code: '', country: 'CM' },
  commission_pricing_mode: 'added_to_price',
};

let mockLocations: BusinessLocation[] = [];
let mockMe: Record<string, unknown> = {};
let mockStripe = false;
const mockList = jest.fn(async () => ({
  success: true,
  data: { business_locations: mockLocations, primary_address_country: 'CM' },
}));
const mockUpdate = jest.fn(async (id: string, payload: Partial<BusinessLocation>) => {
  mockLocations = mockLocations.map((location) =>
    location.id === id ? { ...location, ...payload } : location
  );
  return { success: true, data: { business_location: mockLocations.find((l) => l.id === id) } };
});
const mockNavigate = jest.fn();
let mockOpenSection: ((section: string) => void) | null = null;
const mockNavigation = {
  navigate: (name: string, params: { section?: string }) => {
    mockNavigate(name, params);
    if (name === 'BusinessLocationSection' && params.section) mockOpenSection?.(params.section);
  },
  goBack: jest.fn(),
  setOptions: jest.fn(),
  addListener: jest.fn(() => jest.fn()),
  dispatch: jest.fn(),
};

jest.mock('@react-navigation/native', () => {
  const ReactActual = require('react');
  return {
    ...jest.requireActual('@react-navigation/native'),
    useNavigation: () => mockNavigation,
    useRoute: () => ({ params: { locationId: 'loc-1' } }),
    useFocusEffect: (effect: () => void | (() => void)) => {
      ReactActual.useEffect(effect, [effect]);
    },
  };
});
jest.mock('../../../services/businessApi', () => ({
  businessApi: {
    locations: {
      list: () => mockList(),
      update: (id: string, payload: Partial<BusinessLocation>) => mockUpdate(id, payload),
    },
    dashboard: { getLocationAggregates: async () => ({ success: true, data: { locations: [] } }) },
    orders: { getLocationAvailability: async () => ({ effective_accepting: true }) },
  },
}));
jest.mock('../../../services/businessBoostsApi', () => ({
  businessBoostsApi: {
    eligibility: async () => ({
      eligible: false, reason: 'not_enough_items', reasons: ['not_enough_items'],
      itemCount: 0, minItemsRequired: 5, country: 'CM', paymentSupported: true,
    }),
  },
}));
jest.mock('../../../services/agentApi', () => ({
  agentApi: { accounts: { getInfo: async () => ({ success: true, data: { accounts: [] } }) } },
}));
jest.mock('expo-image-picker', () => ({
  launchImageLibraryAsync: jest.fn(),
  UIImagePickerPreferredAssetRepresentationMode: { Compatible: 'compatible' },
}));
jest.mock('../../../services/businessLocationLogoUpload', () => ({
  uploadBusinessLocationLogo: jest.fn(),
}));
jest.mock('../../../services/restaurantsApi', () => ({ clearRestaurantCaches: jest.fn() }));
jest.mock('../../../hooks/useProfileMe', () => ({ useProfileMe: () => ({ me: mockMe }) }));
jest.mock('../../../hooks/usePermissions', () => ({
  usePermissions: () => ({ can: () => false }),
}));
jest.mock('../../../hooks/useIsStripeRail', () => ({
  useIsStripeRail: () => ({ isStripeRail: mockStripe, loading: false }),
}));
jest.mock('../../../hooks/useBusinessVerificationStatus', () => ({
  useBusinessVerificationStatus: () => ({ status: null }),
}));
jest.mock('../../../hooks/useMobilePaymentPhones', () => ({
  useMobilePaymentPhones: () => ({ phones: [], fetchPhones: jest.fn() }),
}));
jest.mock('../../../hooks/business/useBusinessFocus', () => ({
  useBusinessFocus: () => ({ focus: 'sell_items' }),
}));
jest.mock('../../../hooks/useUserCurrency', () => ({
  useUserCurrency: () => ({ currency: 'XAF' }),
  resolveDisplayCurrency: () => 'XAF',
}));
jest.mock('../../../hooks/business/useLocationTablesEntry', () => ({
  useLocationTablesEntry: () => ({ show: false }),
}));
jest.mock('../../../hooks/business/useSellerCommissionRate', () => ({
  useSellerCommissionRate: () => 7,
}));
jest.mock('../../../components/business/locations/LocationOrdersAvailability', () => ({
  LocationOrdersAvailability: () => null,
}));
jest.mock('../../../components/signup/SignupAddressModal', () => ({ SignupAddressModal: () => null }));
jest.mock('../../../components/business/location-edit/RestaurantOption', () => ({
  RestaurantOption: () => null,
}));
jest.mock('../../../components/dialogs/MobilePaymentPhoneChooserSheet', () => ({
  MobilePaymentPhoneChooserSheet: () => null,
}));
jest.mock('../../../components/dialogs/MobilePaymentPhoneVerifyModal', () => ({
  MobilePaymentPhoneVerifyModal: () => null,
}));
jest.mock('../../../hooks/useKeyboardVerticalOffset', () => ({
  ...jest.requireActual('../../../hooks/useKeyboardVerticalOffset'),
  useKeyboardVerticalOffset: () => 0,
}));
jest.mock('../../../components/business/TransferLocationModal', () => ({
  TransferLocationModal: () => null,
}));

function Harness() {
  const [section, setSection] = useState<string | null>(null);
  mockOpenSection = setSection;
  return (
    <ThemeProvider>
      <BusinessLocationDetailScreen />
      {section ? (
        <BusinessLocationSectionScreen
          {...({
            route: { params: { locationId: 'loc-1', section } },
            navigation: mockNavigation,
          } as unknown as React.ComponentProps<typeof BusinessLocationSectionScreen>)}
        />
      ) : null}
    </ThemeProvider>
  );
}

async function openPricing() {
  await renderWithProviders(<Harness />);
  fireEvent.press(await screen.findByTestId('setting-commission-pricing'));
  expect(mockNavigate).toHaveBeenCalledWith('BusinessLocationSection', {
    locationId: 'loc-1',
    section: 'commission-pricing',
  });
}

describe('mobile location commission pricing settings', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    mockLocations = [{ ...mockLocation }];
    mockMe = {
      id: 'owner',
      business: { id: 'business-1' },
      currency: 'XAF',
      active_context: { kind: 'persona', persona: 'business' },
    };
    mockStripe = false;
    writeLocationsCache(mockLocations, 'CM');
    await i18n.changeLanguage('en');
  });

  afterEach(async () => {
    await cleanup();
    invalidateLocationsCache();
    mockOpenSection = null;
    await i18n.changeLanguage('en');
  });

  it.each([
    ['owner', false],
    ['admin', true],
  ])('lets the %s open the pricing model in one tap and save it', async (role, stripe) => {
    mockStripe = stripe;
    if (role === 'admin') {
      mockMe = { id: 'admin', is_superuser: true, currency: 'XAF' };
    }
    await openPricing();
    expect(await screen.findByTestId('commission-pricing-mode-card')).toBeTruthy();

    fireEvent.press(screen.getByTestId('commission-mode-included'));
    fireEvent.press(await screen.findByTestId('commission-mode-save'));
    expect(mockUpdate).not.toHaveBeenCalled();
    fireEvent.press(await screen.findByText('Switch model'));

    await waitFor(() => {
      expect(mockUpdate).toHaveBeenCalledWith('loc-1', {
        commission_pricing_mode: 'included_in_price',
      });
    });
    expect(await screen.findByTestId('commission-pricing-saved')).toBeTruthy();
    expect(readLocationsCache()?.[0].commission_pricing_mode).toBe('included_in_price');
    expect(screen.getByTestId('setting-commission-pricing').props.accessibilityLabel).toBe(
      'Commission pricing model. Included in your price'
    );
  });

  it('shows the current model read-only to delegated users', async () => {
    mockMe = {
      id: 'delegate',
      currency: 'XAF',
      active_context: { kind: 'delegation', delegationId: 'd1' },
    };
    await openPricing();
    expect(await screen.findByTestId('commission-pricing-mode-readonly')).toBeTruthy();
    expect(screen.queryByTestId('commission-mode-included')).toBeNull();
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('keeps the previous model and shows an error when saving fails', async () => {
    mockUpdate.mockRejectedValueOnce(new Error('Unable to save'));
    await openPricing();
    fireEvent.press(await screen.findByTestId('commission-mode-included'));
    fireEvent.press(await screen.findByTestId('commission-mode-save'));
    fireEvent.press(await screen.findByText('Switch model'));

    expect(await screen.findByText('Unable to save')).toBeTruthy();
    expect(screen.queryByTestId('commission-pricing-saved')).toBeNull();
    expect(readLocationsCache()?.[0].commission_pricing_mode).toBe('added_to_price');
    expect(screen.getByTestId('setting-commission-pricing').props.accessibilityLabel).toBe(
      'Commission pricing model. Added to buyer price'
    );
  });

  it('shows the setting in French', async () => {
    await i18n.changeLanguage('fr');
    await renderWithProviders(<Harness />);
    const row = await screen.findByTestId('setting-commission-pricing');
    expect(row.props.accessibilityLabel).toBe('Modèle de commission. Ajoutée au prix');
  });
});

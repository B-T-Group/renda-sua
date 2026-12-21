import { cleanup, waitFor } from '@testing-library/react-native';
import { renderWithProviders } from '@/__tests__/test-utils';
import { ThemeProvider } from '@/contexts/ThemeContext';
import i18n from '@/i18n';
import ModifyRentalRequestScreen from './ModifyRentalRequestScreen';

const mockDetail = {
  listing: null as unknown,
  bookedWindows: [] as unknown[],
  buffers: null,
  loading: false,
  error: null,
  availabilityError: false,
  refetch: jest.fn(),
};

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), replace: jest.fn() }),
  useRoute: () => ({ params: { requestId: 'req-1' } }),
}));

jest.mock('../../hooks/useRentalListingDetail', () => ({
  useRentalListingDetail: () => mockDetail,
}));

jest.mock('../../stores/RootStore', () => ({
  useStore: () => ({ auth: { isAuthenticated: true }, market: { hydrated: true, selectedCountryCode: 'CA', selectedStateCode: null }, markets: [] }),
}));

jest.mock('../../services/analytics/AppEventsService', () => ({
  trackSiteEvent: jest.fn(),
}));

jest.mock('../../services/rentalsApi', () => ({
  getClientRequests: jest.fn(async () => [
    {
      id: 'req-1',
      status: 'pending',
      edit_version: 1,
      units_requested: 1,
      quoted_total: 90,
      requested_start_at: '2026-11-29T05:00:00.000Z',
      requested_end_at: '2026-11-30T04:59:00.000Z',
      rental_selection_windows: [
        {
          billing: 'all_day',
          calendar_date: '2026-11-29',
          start_at: '2026-11-29T05:00:00.000Z',
          end_at: '2026-11-30T04:59:00.000Z',
        },
      ],
      rental_location_listing: {
        id: 'listing-1',
        base_price_per_day: 45,
        base_price_per_hour: 12,
        rental_item: { name: 'Canon EOS R8', currency: 'CAD', rental_item_images: [] },
      },
    },
  ]),
  modifyRequest: jest.fn(),
}));

const listing = {
  id: 'listing-1',
  base_price_per_day: 45,
  base_price_per_hour: 12,
  units_available: 1,
  rental_item: { name: 'Canon EOS R8', currency: 'CAD', rental_item_images: [] },
};

describe('ModifyRentalRequestScreen', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en');
    mockDetail.listing = listing;
    mockDetail.availabilityError = false;
  });
  afterEach(() => cleanup());

  it('renders the modify form once the request loads', async () => {
    const view = await renderWithProviders(
      <ThemeProvider>
        <ModifyRentalRequestScreen />
      </ThemeProvider>
    );
    await waitFor(() => expect(view.getAllByText('Canon EOS R8').length).toBeGreaterThan(0));
    expect(view.queryByText('Availability is unknown right now. Retry before requesting dates.')).toBeNull();
  });

  it('shows the availability retry notice instead of crashing when availability failed to load', async () => {
    mockDetail.availabilityError = true;
    const view = await renderWithProviders(
      <ThemeProvider>
        <ModifyRentalRequestScreen />
      </ThemeProvider>
    );
    await waitFor(() =>
      expect(view.getByText('Availability is unknown right now. Retry before requesting dates.')).toBeTruthy()
    );
  });
});

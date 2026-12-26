import { act, renderHook } from '@testing-library/react';
import { WORKING_HOURS_PRESET_MON_SAT } from '../components/business/location-setup/locationSetupPresets';
import { useBusinessLocations } from './useBusinessLocations';

const mockPost = jest.fn();
const mockPut = jest.fn();
const mockGet = jest.fn();

jest.mock('./useApiClient', () => ({
  useApiClient: () => ({
    get: mockGet,
    post: mockPost,
    put: mockPut,
    delete: jest.fn(),
  }),
}));

jest.mock('./useRestaurants', () => ({
  clearRestaurantMenuCache: jest.fn(),
}));

describe('useBusinessLocations.addLocation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGet.mockResolvedValue({
      data: {
        success: true,
        data: { business_locations: [], primary_address_country: 'CM' },
      },
    });
    mockPost.mockResolvedValue({
      data: {
        success: true,
        data: {
          business_location: {
            id: 'loc-new',
            name: 'Akwa Branch',
            is_restaurant: true,
            commission_pricing_mode: 'included_in_price',
            hours_confirmed: true,
            operating_hours: WORKING_HOURS_PRESET_MON_SAT,
          },
        },
      },
    });
  });

  it('sends is_restaurant, commission_pricing_mode, and operating_hours atomically in POST without a follow-up PUT', async () => {
    const { result } = renderHook(() => useBusinessLocations('biz-1'));

    await act(async () => {
      await result.current.addLocation({
        name: 'Akwa Branch',
        is_restaurant: true,
        commission_pricing_mode: 'included_in_price',
        operating_hours: WORKING_HOURS_PRESET_MON_SAT,
        address: {
          address_line_1: '123 Rue Akwa',
          city: 'Douala',
          state: 'Littoral',
          postal_code: '',
          country: 'CM',
        },
      });
    });

    expect(mockPost).toHaveBeenCalledTimes(1);
    expect(mockPost).toHaveBeenCalledWith(
      '/business-items/locations',
      expect.objectContaining({
        name: 'Akwa Branch',
        is_restaurant: true,
        commission_pricing_mode: 'included_in_price',
        operating_hours: WORKING_HOURS_PRESET_MON_SAT,
      }),
      expect.anything()
    );
    expect(mockPut).not.toHaveBeenCalled();
  });
});

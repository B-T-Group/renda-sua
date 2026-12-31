import { beforeEach, describe, expect, it, vi } from 'vitest';
import { publicApiGet } from '../services/publicApiClient';
import { alignGeocodeToCscFields } from './addressRegionMatch';
import { resolveTypedSignupAddress } from './resolveTypedSignupAddress';
import type { DeliveryAddressFormValue } from '../components/forms/DeliveryAddressForm';

vi.mock('../services/publicApiClient', () => ({
  publicApiGet: vi.fn(),
}));

vi.mock('./addressRegionMatch', () => ({
  alignGeocodeToCscFields: vi.fn(),
}));

const publicApiGetMock = publicApiGet as unknown as ReturnType<typeof vi.fn>;
const alignMock = alignGeocodeToCscFields as unknown as ReturnType<typeof vi.fn>;

function address(
  overrides: Partial<DeliveryAddressFormValue> = {}
): DeliveryAddressFormValue {
  return {
    address_line_1: '123 Example',
    address_line_2: '',
    country: 'CA',
    state: '',
    city: '',
    postal_code: '',
    ...overrides,
  };
}

describe('resolveTypedSignupAddress', () => {
  beforeEach(() => {
    publicApiGetMock.mockReset();
    alignMock.mockReset();
  });

  it('returns null for a short typed address without calling Places', async () => {
    await expect(
      resolveTypedSignupAddress(address({ address_line_1: 'ab' }))
    ).resolves.toBeNull();
    expect(publicApiGetMock).not.toHaveBeenCalled();
  });

  it('rejects a resolved place from a different signup country', async () => {
    publicApiGetMock
      .mockResolvedValueOnce({
        success: true,
        predictions: [{ place_id: 'place-1' }],
      })
      .mockResolvedValueOnce({
        success: true,
        result: { country: 'CM', formatted_address: 'Douala' },
      });
    alignMock.mockResolvedValue({
      country: 'CM',
      state: 'Littoral',
      city: 'Douala',
    });

    await expect(resolveTypedSignupAddress(address())).resolves.toBeNull();
  });

  it('fills state and city from the top Places prediction', async () => {
    publicApiGetMock
      .mockResolvedValueOnce({
        success: true,
        predictions: [{ place_id: 'place-1' }],
      })
      .mockResolvedValueOnce({
        success: true,
        result: {
          address_line_1: '123 Example St',
          postal_code: 'M5V 2T6',
          country: 'CA',
        },
      });
    alignMock.mockResolvedValue({
      country: 'CA',
      state: 'Ontario',
      city: 'Toronto',
    });

    await expect(resolveTypedSignupAddress(address())).resolves.toMatchObject({
      address_line_1: '123 Example St',
      country: 'CA',
      state: 'Ontario',
      city: 'Toronto',
      postal_code: 'M5V 2T6',
    });
  });
});

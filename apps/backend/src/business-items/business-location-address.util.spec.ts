import { HttpStatus } from '@nestjs/common';
import {
  LOCATION_ADDRESS_IN_USE_CODE,
  LOCATION_ADDRESS_IN_USE_MESSAGE,
  isBusinessLocationAddressUniqueViolation,
  locationAddressInUseException,
} from './business-location-address.util';

describe('business-location-address.util', () => {
  it('detects the location address unique index from a Hasura ClientError', () => {
    const error = {
      message:
        'Uniqueness violation. duplicate key value violates unique constraint "business_locations_address_id_unique_idx"',
      response: {
        errors: [
          {
            message:
              'Uniqueness violation. duplicate key value violates unique constraint "business_locations_address_id_unique_idx"',
          },
        ],
      },
    };
    expect(isBusinessLocationAddressUniqueViolation(error)).toBe(true);
  });

  it('ignores other uniqueness violations', () => {
    const error = new Error(
      'Uniqueness violation. duplicate key value violates unique constraint "stripe_connect_accounts_user_id_key"'
    );
    expect(isBusinessLocationAddressUniqueViolation(error)).toBe(false);
  });

  it('reads the index from a nested GraphQL error when the top message is generic', () => {
    expect(
      isBusinessLocationAddressUniqueViolation({
        message: 'GraphQL Error (Code: 200)',
        response: {
          errors: [
            { message: undefined },
            {
              message:
                'Uniqueness violation. duplicate key value violates unique constraint "business_locations_address_id_unique_idx"',
            },
          ],
        },
      })
    ).toBe(true);
    expect(
      isBusinessLocationAddressUniqueViolation(
        'duplicate key value violates unique constraint "business_locations_address_id_unique_idx"'
      )
    ).toBe(true);
  });

  it('does not treat null, numbers, or a non-array error list as this index', () => {
    expect(isBusinessLocationAddressUniqueViolation(null)).toBe(false);
    expect(isBusinessLocationAddressUniqueViolation(undefined)).toBe(false);
    expect(isBusinessLocationAddressUniqueViolation(409)).toBe(false);
    expect(
      isBusinessLocationAddressUniqueViolation({
        message: 'GraphQL Error',
        response: { errors: 'business_locations_address_id_unique_idx' },
      })
    ).toBe(false);
  });

  it('maps the conflict to HTTP 409 without leaking constraint internals', () => {
    const exception = locationAddressInUseException();
    expect(exception.getStatus()).toBe(HttpStatus.CONFLICT);
    expect(exception.getResponse()).toMatchObject({
      success: false,
      statusCode: 409,
      error: LOCATION_ADDRESS_IN_USE_CODE,
      message: LOCATION_ADDRESS_IN_USE_MESSAGE,
    });
    expect(JSON.stringify(exception.getResponse())).not.toContain(
      'business_locations_address_id_unique_idx'
    );
  });
});

import { HttpException, HttpStatus } from '@nestjs/common';

export const LOCATION_ADDRESS_IN_USE_MESSAGE =
  'This address is already used by a location. Add a different address.';

export const LOCATION_ADDRESS_IN_USE_CODE = 'LOCATION_ADDRESS_IN_USE';

export function isBusinessLocationAddressUniqueViolation(
  error: unknown
): boolean {
  return uniquenessErrorText(error).includes(
    'business_locations_address_id_unique_idx'
  );
}

export function locationAddressInUseException(): HttpException {
  return new HttpException(
    {
      success: false,
      statusCode: HttpStatus.CONFLICT,
      error: LOCATION_ADDRESS_IN_USE_CODE,
      message: LOCATION_ADDRESS_IN_USE_MESSAGE,
    },
    HttpStatus.CONFLICT
  );
}

function uniquenessErrorText(error: unknown): string {
  if (!error || typeof error !== 'object') return String(error ?? '');
  const err = error as {
    message?: unknown;
    response?: { errors?: Array<{ message?: unknown }> };
  };
  const nested = Array.isArray(err.response?.errors)
    ? err.response.errors.map((entry) => String(entry?.message ?? '')).join(' ')
    : '';
  return `${String(err.message ?? '')} ${nested}`;
}

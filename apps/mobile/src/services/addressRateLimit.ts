export interface AddressRateLimitError extends Error {
  status?: number;
  retryAfterSeconds?: number;
}

export function isAddressRateLimited(error: unknown): boolean {
  return (
    !!error &&
    typeof error === 'object' &&
    (error as AddressRateLimitError).status === 429
  );
}

export function parseAddressRetryAfter(
  retryAfter?: string | null,
  legacyRetryAfter?: string | null
): number {
  for (const value of [retryAfter, legacyRetryAfter]) {
    if (!value) continue;
    const seconds = Number(value);
    if (Number.isFinite(seconds) && seconds > 0) return Math.ceil(seconds);
    const date = Date.parse(value);
    if (Number.isFinite(date) && date > Date.now()) {
      return Math.ceil((date - Date.now()) / 1000);
    }
  }
  return 60;
}

export function addressRetrySeconds(error: unknown): number {
  const value = (error as AddressRateLimitError | null)?.retryAfterSeconds;
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? Math.ceil(value)
    : 60;
}

type AddressEndpoint = 'autocomplete' | 'details' | 'reverse';
const blockedUntil: Partial<Record<AddressEndpoint, number>> = {};

function endpointFor(path: string): AddressEndpoint | null {
  if (path.includes('/google/places-autocomplete')) return 'autocomplete';
  if (path.includes('/google/place-details')) return 'details';
  if (path.includes('/google/geocode')) return 'reverse';
  return null;
}

export class AddressCooldownError extends Error {
  status = 429;
  constructor(public retryAfterSeconds: number) {
    super('Address lookup temporarily limited');
  }
}

/** Pause address lookups after HTTP 429 until the server's retry time. */
export async function withAddressCooldown<T>(
  path: string,
  request: () => Promise<T>
): Promise<T> {
  const endpoint = endpointFor(path);
  if (!endpoint) return request();
  const remaining = (blockedUntil[endpoint] || 0) - Date.now();
  if (remaining > 0) {
    throw new AddressCooldownError(Math.ceil(remaining / 1000));
  }
  try {
    return await request();
  } catch (error) {
    if (isAddressRateLimited(error)) {
      const until = Date.now() + addressRetrySeconds(error) * 1000;
      blockedUntil[endpoint] = Math.max(blockedUntil[endpoint] || 0, until);
    }
    throw error;
  }
}

export function addressSearchPaused(): boolean {
  return (blockedUntil.autocomplete || 0) > Date.now();
}

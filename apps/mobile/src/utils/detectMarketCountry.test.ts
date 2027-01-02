import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  getCurrentPositionAsync: vi.fn(),
  Accuracy: { Low: 1 },
  reverseGeocodeAsync: vi.fn(),
}));
vi.mock('expo-location', () => ({
  getCurrentPositionAsync: m.getCurrentPositionAsync,
  reverseGeocodeAsync: m.reverseGeocodeAsync,
  Accuracy: m.Accuracy,
  PermissionStatus: {},
}));
vi.mock('./agentLocationPermissionFlow', () => ({
  requestForegroundPermission: vi.fn(async () => true),
}));
vi.mock('./deviceDefaultCountry', () => ({
  getDeviceDefaultCountryCode: () => 'CM',
}));

import { detectMarketLocation } from './detectMarketCountry';

beforeEach(() => {
  vi.useFakeTimers();
  m.getCurrentPositionAsync.mockResolvedValue({ coords: { latitude: 45, longitude: -73 } });
  m.reverseGeocodeAsync.mockReset();
});
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
});

describe('initial market location detection', () => {
  it('falls back to the device locale when reverse geocoding hangs', async () => {
    m.reverseGeocodeAsync.mockReturnValue(new Promise(() => undefined));
    let result: unknown;
    const pending = detectMarketLocation().then((r) => {
      result = r;
    });
    await vi.advanceTimersByTimeAsync(4999);
    expect(m.reverseGeocodeAsync).toHaveBeenCalledTimes(1);
    expect(result).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    await pending;
    expect(result).toMatchObject({ countryCode: 'CM' });
  });

  it('uses the reverse-geocoded country when it responds in time', async () => {
    m.reverseGeocodeAsync.mockResolvedValue([{ isoCountryCode: 'ca', region: null }]);
    await expect(detectMarketLocation()).resolves.toMatchObject({ countryCode: 'CA' });
  });

  it('falls back to the device locale when reverse geocoding fails', async () => {
    m.reverseGeocodeAsync.mockRejectedValue(new Error('unavailable'));
    await expect(detectMarketLocation()).resolves.toMatchObject({ countryCode: 'CM' });
  });
});

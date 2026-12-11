import { describe, expect, it } from 'vitest';
import {
  formatStoreTime,
  storeAddressText,
  storeCategoryKey,
  storeDirectionsTarget,
  storeHoursRows,
  storeTelUrl,
  storeTodayDay,
  storeWhatsAppUrl,
} from './storeHeader';

describe('storeHeader helpers', () => {
  it('formats store-local times per language', () => {
    expect(formatStoreTime('21:00', 'fr')).toBe('21\u00a0h');
    expect(formatStoreTime('21:30', 'fr')).toBe('21\u00a0h\u00a030');
    expect(formatStoreTime('21:00', 'en')).toBe('9\u00a0PM');
    expect(formatStoreTime('08:30', 'en')).toBe('8:30\u00a0AM');
    expect(formatStoreTime('00:00', 'en')).toBe('12\u00a0AM');
    expect(formatStoreTime(null, 'en')).toBe('');
  });

  it('builds address text and directions target', () => {
    const a = { line: 'Rue de la Joie', city: 'Douala', state: null, country: 'CM', latitude: 4.05, longitude: 9.7 };
    expect(storeAddressText(a)).toBe('Rue de la Joie, Douala');
    expect(storeDirectionsTarget(a)).toBe('4.05,9.7');
    expect(storeDirectionsTarget({ ...a, latitude: null })).toBe('Rue de la Joie, Douala');
    expect(storeAddressText(null)).toBeNull();
    expect(storeDirectionsTarget({ ...a, line: null, city: null, latitude: null })).toBeNull();
  });

  it('builds contact urls only for usable numbers', () => {
    expect(storeTelUrl('+237 6 70 12 34 56')).toBe('tel:+237670123456');
    expect(storeWhatsAppUrl('+237 6 70 12 34 56')).toBe('https://wa.me/237670123456');
    expect(storeTelUrl('')).toBeNull();
    expect(storeWhatsAppUrl(null)).toBeNull();
  });

  it('lists weekly hours with today highlighted, or nothing when all closed', () => {
    const rows = storeHoursRows(
      { monday: { open: '08:00', close: '21:00' }, sunday: { closed: true } },
      'monday'
    );
    expect(rows).toHaveLength(7);
    expect(rows[0]).toEqual({ day: 'monday', closed: false, open: '08:00', close: '21:00', isToday: true });
    expect(rows[6].closed).toBe(true);
    expect(storeHoursRows({ sunday: { closed: true } }, 'monday')).toEqual([]);
    expect(storeHoursRows(null, 'monday')).toEqual([]);
  });

  it('uses the store zone for today', () => {
    expect(storeTodayDay({ next_change: { type: 'closes', at: '', local_time: '21:00', day: 'thursday', is_today: true }, timezone: 'Africa/Douala' })).toBe('thursday');
    expect(storeTodayDay({ next_change: null, timezone: 'Africa/Douala' }, new Date('2026-12-12T09:00:00Z'))).toBe('saturday');
  });

  it('maps known category names to i18n keys', () => {
    expect(storeCategoryKey('Restaurant & Cooked Food')).toBe('stores.categoryNames.cookedFood');
    expect(storeCategoryKey('Unknown thing')).toBeNull();
  });
});

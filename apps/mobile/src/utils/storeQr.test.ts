import { describe, expect, it } from 'vitest';
import { qrLocations, qrMatrix, qrPath, shortStoreLink, whatsappShareUrl } from './storeQr';
import { storePosterWebUrl, storeWebUrl } from './storeWebUrl';

describe('storeQr', () => {
  it('encodes a store link into a square QR matrix with finder patterns', () => {
    const m = qrMatrix('https://app.rendasua.com/store/7c9e6a2f-3b41-4d58-9a0e-5f2d1b8c4e73');
    expect(m.length).toBeGreaterThanOrEqual(21);
    expect(m.every((row) => row.length === m.length)).toBe(true);
    // Top-left finder pattern: dark 7x7 ring with a light ring inside.
    expect(m[0].slice(0, 7).every(Boolean)).toBe(true);
    expect(m[1][1]).toBe(false);
    expect(m[3][3]).toBe(true);
  });

  it('builds one path with merged runs', () => {
    expect(qrPath([[true, true, false, true]])).toBe('M0 0h2v1h-2zM3 0h1v1h-1z');
    expect(qrPath([[true]], 4)).toBe('M4 4h1v1h-1z');
  });

  it('encodes the WhatsApp message', () => {
    expect(whatsappShareUrl('Hi & bye https://x.y/store/1')).toBe(
      'https://wa.me/?text=Hi%20%26%20bye%20https%3A%2F%2Fx.y%2Fstore%2F1'
    );
  });

  it('lists active locations, primary first', () => {
    const rows = [
      { id: 'b', name: 'Bonamoussadi', is_active: true, is_primary: false },
      { id: 'x', name: 'Closed', is_active: false, is_primary: false },
      { id: 'a', name: 'Akwa', is_active: true, is_primary: false },
      { id: 'p', name: 'Main', is_active: true, is_primary: true },
    ];
    expect(qrLocations(rows).map((r) => r.id)).toEqual(['p', 'a', 'b']);
  });

  it('shortens long links for display', () => {
    expect(shortStoreLink('https://app.rendasua.com/store/abc')).toBe('app.rendasua.com/store/abc');
    expect(shortStoreLink('https://app.rendasua.com/store/7c9e6a2f-3b41-4d58-9a0e')).toMatch(/…$/);
  });

  it('points the poster outside /store/* and follows the API environment', () => {
    expect(storePosterWebUrl('loc-1', 'https://prod.api.rendasua.com/api')).toBe(
      'https://app.rendasua.com/store-poster/loc-1'
    );
    expect(storePosterWebUrl('loc-1', 'https://dev.api.rendasua.com/api')).toBe(
      'https://dev-app.rendasua.com/store-poster/loc-1'
    );
    expect(storeWebUrl('loc-1', 'https://prod.api.rendasua.com/api')).toBe('https://app.rendasua.com/store/loc-1');
  });
});

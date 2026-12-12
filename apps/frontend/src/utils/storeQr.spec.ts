import {
  qrLocations,
  storeLinkFor,
  storePosterPath,
  storeQrFileName,
  whatsappShareUrl,
} from './storeQr';

describe('storeQr helpers', () => {
  it('builds the public store link on the current origin', () => {
    expect(storeLinkFor('https://rendasua.com', 'loc-1')).toBe('https://rendasua.com/store/loc-1');
    expect(storeLinkFor('https://dev.rendasua.com/', 'loc-1')).toBe('https://dev.rendasua.com/store/loc-1');
  });

  it('keeps the poster page outside /store/* so app links never catch it', () => {
    expect(storePosterPath('loc-1')).toBe('/store-poster/loc-1');
    expect(storePosterPath('loc-1').startsWith('/store/')).toBe(false);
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

  it('makes a safe file name', () => {
    expect(storeQrFileName('Boutique Élégance & Co')).toBe('rendasua-boutique-elegance-co-qr.png');
    expect(storeQrFileName('***')).toBe('rendasua-store-qr.png');
  });
});

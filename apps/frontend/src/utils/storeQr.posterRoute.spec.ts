import { isStorePosterRoute, storePosterPath } from './storeQr';

describe('isStorePosterRoute', () => {
  it('matches the printable poster route, with or without a trailing slash', () => {
    expect(isStorePosterRoute(storePosterPath('loc-1'))).toBe(true);
    expect(isStorePosterRoute('/store-poster/loc-1')).toBe(true);
    expect(isStorePosterRoute('/store-poster/loc-1/')).toBe(true);
    expect(isStorePosterRoute('/store-poster/a%20b')).toBe(true);
  });

  it('does not match store pages or other routes, so their chrome stays', () => {
    expect(isStorePosterRoute('/store-poster')).toBe(false);
    expect(isStorePosterRoute('/store-poster/')).toBe(false);
    expect(isStorePosterRoute('/store-poster/loc-1/extra')).toBe(false);
    expect(isStorePosterRoute('/store/loc-1')).toBe(false);
    expect(isStorePosterRoute('/stores')).toBe(false);
    expect(isStorePosterRoute('/')).toBe(false);
  });
});

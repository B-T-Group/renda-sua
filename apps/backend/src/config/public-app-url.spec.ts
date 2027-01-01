import { resolvePublicAppUrl, toAppOrigin } from './public-app-url';

describe('public app origin', () => {
  it('maps marketing hosts to the app host', () => {
    expect(toAppOrigin('https://rendasua.com')).toBe('https://app.rendasua.com');
    expect(toAppOrigin('https://www.rendasua.com/')).toBe('https://app.rendasua.com');
    expect(toAppOrigin('https://dev.rendasua.com')).toBe('https://dev-app.rendasua.com');
  });

  it('leaves app hosts, localhost and unknown origins unchanged', () => {
    expect(toAppOrigin('https://app.rendasua.com')).toBe('https://app.rendasua.com');
    expect(toAppOrigin('http://localhost:4200')).toBe('http://localhost:4200');
    expect(toAppOrigin('not a url')).toBe('not a url');
  });

  it('prefers PUBLIC_APP_WEB_URL, else derives from PUBLIC_WEB_APP_URL', () => {
    expect(resolvePublicAppUrl({ PUBLIC_WEB_APP_URL: 'https://dev.rendasua.com' })).toBe(
      'https://dev-app.rendasua.com'
    );
    expect(resolvePublicAppUrl({})).toBe('https://app.rendasua.com');
    expect(
      resolvePublicAppUrl({
        PUBLIC_APP_WEB_URL: 'https://app.rendasua.com/',
        PUBLIC_WEB_APP_URL: 'https://rendasua.com',
      })
    ).toBe('https://app.rendasua.com');
  });
});

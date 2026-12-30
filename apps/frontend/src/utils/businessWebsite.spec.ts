import { looksLikeWebsite, safeWebsiteHref, websiteDisplayDomain } from './businessWebsite';

describe('businessWebsite', () => {
  it('shows the bare domain', () => {
    expect(websiteDisplayDomain('https://www.myremih.com/')).toBe('myremih.com');
    expect(websiteDisplayDomain('http://shop.myremih.com/a')).toBe('shop.myremih.com');
    expect(websiteDisplayDomain(null)).toBeNull();
  });

  it('only opens http(s) links', () => {
    expect(safeWebsiteHref('https://myremih.com/')).toBe('https://myremih.com/');
    expect(safeWebsiteHref('javascript:alert(1)')).toBeNull();
    expect(safeWebsiteHref('data:text/html,hello')).toBeNull();
    expect(safeWebsiteHref('myremih.com')).toBeNull();
  });

  it('accepts bare domains and rejects other schemes', () => {
    expect(looksLikeWebsite('')).toBe(true);
    expect(looksLikeWebsite('myremih.com')).toBe(true);
    expect(looksLikeWebsite('https://myremih.com/shop')).toBe(true);
    expect(looksLikeWebsite('javascript:alert(1)')).toBe(false);
    expect(looksLikeWebsite('ftp://myremih.com')).toBe(false);
    expect(looksLikeWebsite('not a site')).toBe(false);
  });
});

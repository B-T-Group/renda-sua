import { describe, expect, it } from 'vitest';
import { parseStoreQrPayload } from './storeQrScan';

const ID = '9b1d2c3e-0000-4000-8000-000000000001';

describe('parseStoreQrPayload', () => {
  it('accepts prod, www and dev Rendasua store URLs', () => {
    expect(parseStoreQrPayload(`https://rendasua.com/store/${ID}`)).toBe(ID);
    expect(parseStoreQrPayload(`https://www.rendasua.com/store/${ID}`)).toBe(ID);
    expect(parseStoreQrPayload(`https://dev.rendasua.com/store/${ID}/`)).toBe(ID);
    expect(parseStoreQrPayload(`https://rendasua.com/store/${ID}?src=poster`)).toBe(ID);
    expect(parseStoreQrPayload(`  https://rendasua.com/store/${ID}  `)).toBe(ID);
  });

  it('accepts /app/store/:id links on Rendasua hosts', () => {
    expect(parseStoreQrPayload(`https://rendasua.com/app/store/${ID}`)).toBe(ID);
  });

  it('accepts the rendasua:// custom scheme', () => {
    expect(parseStoreQrPayload(`rendasua://store/${ID}`)).toBe(ID);
    expect(parseStoreQrPayload(`rendasua://app/store/${ID}`)).toBe(ID);
  });

  it('rejects foreign hosts, including look-alike hosts', () => {
    expect(parseStoreQrPayload(`https://evil.example/store/${ID}`)).toBeNull();
    expect(parseStoreQrPayload(`https://rendasua.com.evil.example/store/${ID}`)).toBeNull();
    expect(parseStoreQrPayload(`https://notrendasua.com/store/${ID}`)).toBeNull();
    expect(parseStoreQrPayload(`https://shop.dev.rendasua.com/store/${ID}`)).toBeNull();
  });

  it('rejects non-store Rendasua URLs', () => {
    expect(parseStoreQrPayload(`https://rendasua.com/items/${ID}/seo`)).toBeNull();
    expect(parseStoreQrPayload(`https://rendasua.com/store-poster/${ID}`)).toBeNull();
    expect(parseStoreQrPayload(`https://rendasua.com/store/${ID}/extra`)).toBeNull();
    expect(parseStoreQrPayload('https://rendasua.com/store/')).toBeNull();
    expect(parseStoreQrPayload('https://rendasua.com/')).toBeNull();
    expect(parseStoreQrPayload(`rendasua://orders/${ID}`)).toBeNull();
  });

  it('rejects path tricks, look-alike userinfo, and overlong ids', () => {
    expect(parseStoreQrPayload(`https://RENDASUA.COM/store/${ID}`)).toBe(ID);
    expect(parseStoreQrPayload(`https://user:pass@rendasua.com/store/${ID}`)).toBe(ID);
    expect(parseStoreQrPayload(`https://rendasua.com/store/${'a'.repeat(128)}`)).toBe('a'.repeat(128));
    expect(parseStoreQrPayload(`https://rendasua.com/store/${'a'.repeat(129)}`)).toBeNull();
    expect(parseStoreQrPayload(`https://rendasua.com/store/${ID}.`)).toBeNull();
    expect(parseStoreQrPayload('https://rendasua.com/store/%2e%2e')).toBeNull();
    expect(parseStoreQrPayload(`https://rendasua.com/store/${ID}%2Fsecret`)).toBeNull();
    expect(parseStoreQrPayload(`https://rendasua.com/store/${ID}%2e%2e`)).toBeNull();
    expect(parseStoreQrPayload(`https://rendasua.com/store/${ID}%00`)).toBeNull();
    expect(parseStoreQrPayload(`https://rendasua.com/Store/${ID}`)).toBeNull();
    expect(parseStoreQrPayload(`https://rendasua.com@evil.com/store/${ID}`)).toBeNull();
    expect(parseStoreQrPayload(`https://evil.com@rendasua.com/store/${ID}`)).toBe(ID);
  });

  it('rejects non-URL payloads and other schemes', () => {
    expect(parseStoreQrPayload('hello world')).toBeNull();
    expect(parseStoreQrPayload('')).toBeNull();
    expect(parseStoreQrPayload(null)).toBeNull();
    expect(parseStoreQrPayload('javascript:alert(1)')).toBeNull();
    expect(parseStoreQrPayload(`ftp://rendasua.com/store/${ID}`)).toBeNull();
  });
});

import {
  isBlockedIp,
  resolveAndValidateHost,
  SafeUrlFetchError,
  validateExternalUrl,
} from './safe-url-fetch.util';
import { URL_IMPORT_ERROR_CODES } from './url-import.constants';

describe('safe-url-fetch SSRF validation', () => {
  it('blocks private, loopback, link-local, metadata, and reserved IPv4 addresses', () => {
    const blocked = [
      '0.0.0.0',
      '10.0.0.1',
      '100.64.0.1',
      '127.0.0.1',
      '169.254.169.254',
      '172.16.0.1',
      '172.31.255.254',
      '192.168.1.10',
      '224.0.0.1',
      '255.255.255.255',
    ];
    for (const ip of blocked) {
      expect(isBlockedIp(ip)).toBe(true);
    }
    expect(isBlockedIp('93.184.216.34')).toBe(false);
    expect(isBlockedIp('1.1.1.1')).toBe(false);
  });

  it('blocks private, loopback, link-local, and IPv4-mapped IPv6 addresses', () => {
    const blocked = [
      '::',
      '::1',
      'fc00::1',
      'fd12:3456:789a::1',
      'fe80::1',
      'ff02::1',
      '::ffff:127.0.0.1',
      '::ffff:169.254.169.254',
      '::ffff:10.0.0.5',
      '64:ff9b::169.254.169.254',
    ];
    for (const ip of blocked) {
      expect(isBlockedIp(ip)).toBe(true);
    }
    expect(isBlockedIp('2606:2800:220:1:248:1893:25c8:1946')).toBe(false);
  });

  it('rejects non-HTTP(S) schemes, credentials, non-standard ports, and local hostnames', () => {
    const invalid = [
      'file:///etc/passwd',
      'ftp://files.example.com/item.jpg',
      'https://user:pass@shop.example.com/product',
      'https://shop.example.com:8443/product',
      'http://shop.example.com:8080/product',
      'http://localhost/admin',
      'https://metadata.google.internal/computeMetadata/v1/',
      'http://169.254.169.254/latest/meta-data/',
      'http://[::1]/',
    ];
    for (const url of invalid) {
      expect(() => validateExternalUrl(url)).toThrow(SafeUrlFetchError);
    }
    expect(validateExternalUrl('https://shop.example.com/products/shoe').hostname).toBe(
      'shop.example.com'
    );
    expect(validateExternalUrl('https://shop.example.com:443/products/shoe').hostname).toBe(
      'shop.example.com'
    );
  });

  it('rejects DNS resolution if any returned A/AAAA record is private', async () => {
    await expect(
      resolveAndValidateHost('rebind.example.com', async () => [
        { address: '93.184.216.34', family: 4 },
        { address: '169.254.169.254', family: 4 },
      ])
    ).rejects.toMatchObject({ code: URL_IMPORT_ERROR_CODES.BLOCKED_URL });

    const resolved = await resolveAndValidateHost('shop.example.com', async () => [
      { address: '93.184.216.34', family: 4 },
    ]);
    expect(resolved).toEqual({ address: '93.184.216.34', family: 4 });
  });
});

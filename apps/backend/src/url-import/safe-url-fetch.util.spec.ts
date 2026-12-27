import * as http from 'http';
import * as net from 'net';
import * as zlib from 'zlib';
import {
  isBlockedIp,
  safeUrlFetch,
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

describe('safeUrlFetch pinned DNS over a real HTTP connection', () => {
  let server: http.Server;
  let port: number;
  let previousAutoSelectFamily: boolean;
  const publicAddress = '93.184.216.34';
  const lookupFn = async () => [{ address: publicAddress, family: 4 }];
  let observedLookups: Array<{ all: boolean; result: unknown }>;
  let receivedHosts: Array<string | undefined>;

  beforeAll(async () => {
    server = http.createServer((req, res) => {
      receivedHosts.push(req.headers.host);
      if (req.url === '/redirect') {
        res.writeHead(302, { Location: '/product' });
        res.end();
        return;
      }
      if (req.url === '/private-redirect') {
        res.writeHead(302, { Location: 'http://127.0.0.1/private' });
        res.end();
        return;
      }
      if (req.url === '/blocked') {
        res.writeHead(403, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end('<html><body>Forbidden</body></html>');
        return;
      }
      if (req.url === '/challenge') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end('<html><head><title>Just a moment...</title></head></html>');
        return;
      }
      if (req.url === '/huge') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end('<html><body>' + 'x'.repeat(2048) + '</body></html>');
        return;
      }
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Encoding': 'gzip',
      });
      res.end(zlib.gzipSync('<html><body>Pinned product page</body></html>'));
    });
    await new Promise<void>((resolve) =>
      server.listen(0, '127.0.0.1', resolve)
    );
    port = (server.address() as net.AddressInfo).port;
  });

  beforeEach(() => {
    previousAutoSelectFamily = net.getDefaultAutoSelectFamily();
    observedLookups = [];
    receivedHosts = [];
    const originalRequest = http.request;
    // Keep public URL validation intact and route only the transport to the local server.
    jest.spyOn(http, 'request').mockImplementation(((
      options: http.RequestOptions,
      listener: (res: http.IncomingMessage) => void
    ) => {
      const pinnedLookup = options.lookup;
      if (!pinnedLookup) throw new Error('Expected a pinned DNS lookup');
      const lookup: net.LookupFunction = (
        hostname,
        lookupOptions,
        callback
      ) => {
        pinnedLookup(hostname, lookupOptions, (err, address, family) => {
          observedLookups.push({
            all: lookupOptions.all === true,
            result: address,
          });
          if (Array.isArray(address)) {
            callback(
              err,
              address.map((entry) => ({
                ...entry,
                address:
                  entry.address === publicAddress ? '127.0.0.1' : entry.address,
              }))
            );
          } else {
            callback(
              err,
              address === publicAddress ? '127.0.0.1' : address,
              family
            );
          }
        });
      };
      return originalRequest(
        { ...options, port, agent: false, lookup },
        listener
      );
    }) as typeof http.request);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    net.setDefaultAutoSelectFamily(previousAutoSelectFamily);
  });

  afterAll(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  });

  it.each([true, false])(
    'fetches a pinned hostname and follows redirects (autoSelectFamily=%s)',
    async (autoSelectFamily) => {
      net.setDefaultAutoSelectFamily(autoSelectFamily);
      const result = await safeUrlFetch('http://shop.example.com/redirect', {
        lookupFn,
      });

      expect(result.statusCode).toBe(200);
      expect(result.finalUrl).toBe('http://shop.example.com/product');
      expect(result.body.toString('utf8')).toContain('Pinned product page');
      expect(receivedHosts).toEqual(['shop.example.com', 'shop.example.com']);
      expect(observedLookups).toEqual([
        {
          all: autoSelectFamily,
          result: autoSelectFamily
            ? [{ address: publicAddress, family: 4 }]
            : publicAddress,
        },
        {
          all: autoSelectFamily,
          result: autoSelectFamily
            ? [{ address: publicAddress, family: 4 }]
            : publicAddress,
        },
      ]);
    }
  );

  it('still blocks loopback destinations and redirects to them', async () => {
    net.setDefaultAutoSelectFamily(true);
    await expect(
      safeUrlFetch('http://shop.example.com/product', {
        lookupFn: async () => [{ address: '127.0.0.1', family: 4 }],
      })
    ).rejects.toMatchObject({ code: URL_IMPORT_ERROR_CODES.BLOCKED_URL });
    expect(receivedHosts).toHaveLength(0);

    await expect(
      safeUrlFetch('http://shop.example.com/private-redirect', { lookupFn })
    ).rejects.toMatchObject({ code: URL_IMPORT_ERROR_CODES.BLOCKED_URL });
    expect(receivedHosts).toEqual(['shop.example.com']);
  });

  it('treats 403 and Cloudflare challenge pages as SITE_BLOCKED_FETCH', async () => {
    await expect(
      safeUrlFetch('http://shop.example.com/blocked', { lookupFn })
    ).rejects.toMatchObject({
      code: URL_IMPORT_ERROR_CODES.SITE_BLOCKED_FETCH,
    });
    await expect(
      safeUrlFetch('http://shop.example.com/challenge', { lookupFn })
    ).rejects.toMatchObject({
      code: URL_IMPORT_ERROR_CODES.SITE_BLOCKED_FETCH,
    });
  });

  it('rejects bodies larger than maxBytes', async () => {
    await expect(
      safeUrlFetch('http://shop.example.com/huge', { lookupFn, maxBytes: 64 })
    ).rejects.toMatchObject({
      code: URL_IMPORT_ERROR_CODES.RESPONSE_TOO_LARGE,
    });
  });
});

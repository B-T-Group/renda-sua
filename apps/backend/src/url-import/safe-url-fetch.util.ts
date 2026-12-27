import * as dns from 'dns';
import * as http from 'http';
import * as https from 'https';
import * as net from 'net';
import * as zlib from 'zlib';
import {
  URL_IMPORT_CONNECT_TIMEOUT_MS,
  URL_IMPORT_ERROR_CODES,
  URL_IMPORT_MAX_HTML_BYTES,
  URL_IMPORT_MAX_REDIRECTS,
  URL_IMPORT_OVERALL_TIMEOUT_MS,
  URL_IMPORT_USER_AGENT,
  type UrlImportErrorCode,
} from './url-import.constants';

export class SafeUrlFetchError extends Error {
  constructor(
    public readonly code: UrlImportErrorCode,
    message: string,
    public readonly statusCode?: number
  ) {
    super(message);
    this.name = 'SafeUrlFetchError';
  }
}

export interface SafeUrlFetchOptions {
  maxBytes?: number;
  maxRedirects?: number;
  connectTimeoutMs?: number;
  overallTimeoutMs?: number;
  accept?: string;
  userAgent?: string;
  /** Injectable DNS lookup for unit tests. */
  lookupFn?: (
    hostname: string
  ) => Promise<Array<{ address: string; family: number }>>;
}

export interface SafeUrlFetchResult {
  finalUrl: string;
  statusCode: number;
  contentType: string;
  headers: Record<string, string>;
  body: Buffer;
}

const REDIRECT_STATUS_CODES = new Set([301, 302, 303, 307, 308]);
const SITE_BLOCKED_STATUS_CODES = new Set([401, 403, 429, 503]);

function isBlockedIpv4(ip: string): boolean {
  const parts = ip.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b, c] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24
  if (a === 192 && b === 0 && c === 2) return true; // 192.0.2.0/24 TEST-NET-1
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15
  if (a === 198 && b === 51 && c === 100) return true; // 198.51.100.0/24 TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return true; // 203.0.113.0/24 TEST-NET-3
  if (a >= 224) return true; // 224.0.0.0/4 multicast + 240.0.0.0/4 reserved
  return false;
}

function expandIpv6(ip: string): number[] | null {
  const withoutZone = ip.split('%')[0].toLowerCase();
  const lastColon = withoutZone.lastIndexOf(':');
  let normalized = withoutZone;
  if (lastColon !== -1 && withoutZone.slice(lastColon + 1).includes('.')) {
    const ipv4Part = withoutZone.slice(lastColon + 1);
    if (net.isIP(ipv4Part) !== 4) return null;
    const octets = ipv4Part.split('.').map(Number);
    const high = ((octets[0] << 8) | octets[1]).toString(16);
    const low = ((octets[2] << 8) | octets[3]).toString(16);
    normalized = withoutZone.slice(0, lastColon) + ':' + high + ':' + low;
  }

  const halves = normalized.split('::');
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(':') : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const missing = 8 - (left.length + right.length);
  if (halves.length === 1 && missing !== 0) return null;
  if (halves.length === 2 && missing < 1) return null;

  const full = [
    ...left,
    ...Array<string>(halves.length === 2 ? missing : 0).fill('0'),
    ...right,
  ];
  if (full.length !== 8) return null;

  const groups: number[] = [];
  for (const g of full) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
    groups.push(parseInt(g, 16));
  }
  return groups;
}

function isBlockedIpv6(ip: string): boolean {
  const groups = expandIpv6(ip);
  if (!groups) return true;

  const firstSevenZero = groups.slice(0, 7).every((g) => g === 0);
  if (firstSevenZero && (groups[7] === 0 || groups[7] === 1)) return true;

  if (
    groups[0] === 0 &&
    groups[1] === 0 &&
    groups[2] === 0 &&
    groups[3] === 0 &&
    groups[4] === 0 &&
    groups[5] === 0xffff
  ) {
    const a = (groups[6] >> 8) & 0xff;
    const b = groups[6] & 0xff;
    const c = (groups[7] >> 8) & 0xff;
    const d = groups[7] & 0xff;
    return isBlockedIpv4([a, b, c, d].join('.'));
  }

  if ((groups[0] & 0xfe00) === 0xfc00) return true; // fc00::/7 ULA
  if ((groups[0] & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
  if ((groups[0] & 0xff00) === 0xff00) return true; // ff00::/8 multicast
  if (groups[0] === 0x0100 && groups[1] === 0 && groups[2] === 0 && groups[3] === 0) {
    return true;
  }
  if (groups[0] === 0x2001 && groups[1] === 0x0db8) return true;
  if (
    groups[0] === 0x0064 &&
    groups[1] === 0xff9b &&
    groups[2] === 0 &&
    groups[3] === 0 &&
    groups[4] === 0 &&
    groups[5] === 0
  ) {
    const a = (groups[6] >> 8) & 0xff;
    const b = groups[6] & 0xff;
    const c = (groups[7] >> 8) & 0xff;
    const d = groups[7] & 0xff;
    return isBlockedIpv4([a, b, c, d].join('.'));
  }

  return false;
}

export function isBlockedIp(ip: string): boolean {
  const cleaned = ip.trim().replace(/^\[|\]$/g, '');
  const version = net.isIP(cleaned);
  if (version === 4) return isBlockedIpv4(cleaned);
  if (version === 6) return isBlockedIpv6(cleaned);
  return true;
}

export function validateExternalUrl(rawUrl: string): URL {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) {
    throw new SafeUrlFetchError(
      URL_IMPORT_ERROR_CODES.INVALID_URL,
      'Please enter a valid http or https URL.'
    );
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new SafeUrlFetchError(
      URL_IMPORT_ERROR_CODES.INVALID_URL,
      'Please enter a valid http or https URL.'
    );
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new SafeUrlFetchError(
      URL_IMPORT_ERROR_CODES.BLOCKED_URL,
      'Only http and https URLs are allowed.'
    );
  }

  if (parsed.username || parsed.password) {
    throw new SafeUrlFetchError(
      URL_IMPORT_ERROR_CODES.BLOCKED_URL,
      'URLs with embedded credentials are not allowed.'
    );
  }

  if (parsed.port) {
    const allowedPort = parsed.protocol === 'https:' ? '443' : '80';
    if (parsed.port !== allowedPort) {
      throw new SafeUrlFetchError(
        URL_IMPORT_ERROR_CODES.BLOCKED_URL,
        'Only standard ports (80 and 443) are allowed.'
      );
    }
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    throw new SafeUrlFetchError(
      URL_IMPORT_ERROR_CODES.BLOCKED_URL,
      'Private or local network URLs are not allowed.'
    );
  }

  const hostUnwrapped = host.replace(/^\[|\]$/g, '');
  if (net.isIP(hostUnwrapped) !== 0 && isBlockedIp(hostUnwrapped)) {
    throw new SafeUrlFetchError(
      URL_IMPORT_ERROR_CODES.BLOCKED_URL,
      'Private or reserved IP addresses are not allowed.'
    );
  }

  return parsed;
}

export async function resolveAndValidateHost(
  hostname: string,
  lookupFn?: (
    hostname: string
  ) => Promise<Array<{ address: string; family: number }>>
): Promise<{ address: string; family: number }> {
  const unwrapped = hostname.replace(/^\[|\]$/g, '');
  const literalVersion = net.isIP(unwrapped);
  if (literalVersion !== 0) {
    if (isBlockedIp(unwrapped)) {
      throw new SafeUrlFetchError(
        URL_IMPORT_ERROR_CODES.BLOCKED_URL,
        'Private or reserved IP addresses are not allowed.'
      );
    }
    return { address: unwrapped, family: literalVersion };
  }

  let records: Array<{ address: string; family: number }>;
  try {
    records = lookupFn
      ? await lookupFn(hostname)
      : await dns.promises.lookup(hostname, { all: true, verbatim: true });
  } catch {
    throw new SafeUrlFetchError(
      URL_IMPORT_ERROR_CODES.FETCH_FAILED,
      'Could not resolve the website address.'
    );
  }

  if (!records || records.length === 0) {
    throw new SafeUrlFetchError(
      URL_IMPORT_ERROR_CODES.FETCH_FAILED,
      'Could not resolve the website address.'
    );
  }

  for (const record of records) {
    if (isBlockedIp(record.address)) {
      throw new SafeUrlFetchError(
        URL_IMPORT_ERROR_CODES.BLOCKED_URL,
        'This URL resolves to a private or reserved network address.'
      );
    }
  }

  return records.find((r) => r.family === 4) ?? records[0];
}

function isBotChallengeResponse(
  statusCode: number,
  headers: Record<string, string>,
  body: Buffer
): boolean {
  if (SITE_BLOCKED_STATUS_CODES.has(statusCode)) return true;
  if (headers['cf-mitigated']?.toLowerCase().includes('challenge')) return true;
  const snippet = body.subarray(0, 4096).toString('utf8').toLowerCase();
  if (
    snippet.includes('<title>just a moment...</title>') ||
    snippet.includes('cf-browser-verification') ||
    snippet.includes('enable javascript and cookies to continue')
  ) {
    return true;
  }
  return false;
}

function executeSinglePinnedRequest(
  url: URL,
  pinned: { address: string; family: number },
  opts: {
    maxBytes: number;
    connectTimeoutMs: number;
    remainingMs: number;
    accept: string;
    userAgent: string;
  }
): Promise<{
  statusCode: number;
  headers: Record<string, string>;
  body: Buffer;
}> {
  return new Promise((resolve, reject) => {
    const isHttps = url.protocol === 'https:';
    const transport = isHttps ? https : http;
    let settled = false;

    const finish = (
      err: Error | null,
      res?: { statusCode: number; headers: Record<string, string>; body: Buffer }
    ) => {
      if (settled) return;
      settled = true;
      clearTimeout(overallTimer);
      if (err) reject(err);
      else resolve(res!);
    };

    const req = transport.request(
      {
        protocol: url.protocol,
        hostname: url.hostname,
        port: url.port ? Number(url.port) : isHttps ? 443 : 80,
        path: url.pathname + url.search,
        method: 'GET',
        headers: {
          'User-Agent': opts.userAgent,
          Accept: opts.accept,
          'Accept-Encoding': 'gzip, deflate, br',
          'Accept-Language': 'en-US,en;q=0.9,fr;q=0.8',
          Host: url.host,
        },
        servername: isHttps && net.isIP(url.hostname) === 0 ? url.hostname : undefined,
        lookup: (_hostname, options, callback) => {
          if (typeof options === 'object' && options?.all) {
            (
              callback as unknown as (
                err: NodeJS.ErrnoException | null,
                addresses: dns.LookupAddress[]
              ) => void
            )(null, [{ address: pinned.address, family: pinned.family }]);
            return;
          }
          callback(null, pinned.address, pinned.family);
        },
      },
      (res) => {
        const statusCode = res.statusCode ?? 0;
        const headers: Record<string, string> = {};
        for (const [k, v] of Object.entries(res.headers)) {
          if (typeof v === 'string') headers[k.toLowerCase()] = v;
          else if (Array.isArray(v)) headers[k.toLowerCase()] = v.join(', ');
        }

        if (REDIRECT_STATUS_CODES.has(statusCode)) {
          res.resume();
          finish(null, { statusCode, headers, body: Buffer.alloc(0) });
          return;
        }

        const contentEncoding = (headers['content-encoding'] || '').toLowerCase();
        let stream: NodeJS.ReadableStream = res;
        if (contentEncoding === 'gzip') {
          const gunzip = zlib.createGunzip();
          res.pipe(gunzip);
          stream = gunzip;
        } else if (contentEncoding === 'deflate') {
          const inflate = zlib.createInflate();
          res.pipe(inflate);
          stream = inflate;
        } else if (contentEncoding === 'br') {
          const brotli = zlib.createBrotliDecompress();
          res.pipe(brotli);
          stream = brotli;
        }

        const chunks: Buffer[] = [];
        let totalBytes = 0;

        stream.on('data', (chunk: Buffer) => {
          totalBytes += chunk.length;
          if (totalBytes > opts.maxBytes) {
            req.destroy();
            res.destroy();
            finish(
              new SafeUrlFetchError(
                URL_IMPORT_ERROR_CODES.RESPONSE_TOO_LARGE,
                'The page or image is too large to import.'
              )
            );
            return;
          }
          chunks.push(chunk);
        });

        stream.on('end', () => {
          finish(null, { statusCode, headers, body: Buffer.concat(chunks) });
        });

        stream.on('error', () => {
          finish(
            new SafeUrlFetchError(
              URL_IMPORT_ERROR_CODES.FETCH_FAILED,
              'Failed to read response from the website.'
            )
          );
        });
      }
    );

    req.setTimeout(Math.min(opts.connectTimeoutMs, opts.remainingMs), () => {
      req.destroy();
      finish(
        new SafeUrlFetchError(
          URL_IMPORT_ERROR_CODES.FETCH_TIMEOUT,
          'The website took too long to respond.'
        )
      );
    });

    const overallTimer = setTimeout(() => {
      req.destroy();
      finish(
        new SafeUrlFetchError(
          URL_IMPORT_ERROR_CODES.FETCH_TIMEOUT,
          'The website took too long to respond.'
        )
      );
    }, Math.max(100, opts.remainingMs));

    req.on('error', (err) => {
      if (err instanceof SafeUrlFetchError) {
        finish(err);
      } else {
        finish(
          new SafeUrlFetchError(
            URL_IMPORT_ERROR_CODES.FETCH_FAILED,
            'Could not connect to the website.'
          )
        );
      }
    });

    req.end();
  });
}

export async function safeUrlFetch(
  rawUrl: string,
  options: SafeUrlFetchOptions = {}
): Promise<SafeUrlFetchResult> {
  const maxBytes = options.maxBytes ?? URL_IMPORT_MAX_HTML_BYTES;
  const maxRedirects = options.maxRedirects ?? URL_IMPORT_MAX_REDIRECTS;
  const connectTimeoutMs =
    options.connectTimeoutMs ?? URL_IMPORT_CONNECT_TIMEOUT_MS;
  const overallTimeoutMs =
    options.overallTimeoutMs ?? URL_IMPORT_OVERALL_TIMEOUT_MS;
  const accept =
    options.accept ??
    'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8';
  const userAgent = options.userAgent ?? URL_IMPORT_USER_AGENT;

  const deadline = Date.now() + overallTimeoutMs;
  let currentUrl = validateExternalUrl(rawUrl);

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const remainingMs = deadline - Date.now();
    if (remainingMs <= 0) {
      throw new SafeUrlFetchError(
        URL_IMPORT_ERROR_CODES.FETCH_TIMEOUT,
        'The website took too long to respond.'
      );
    }

    const pinned = await resolveAndValidateHost(
      currentUrl.hostname,
      options.lookupFn
    );

    const res = await executeSinglePinnedRequest(currentUrl, pinned, {
      maxBytes,
      connectTimeoutMs,
      remainingMs,
      accept,
      userAgent,
    });

    if (REDIRECT_STATUS_CODES.has(res.statusCode)) {
      const location = res.headers['location'];
      if (!location) {
        throw new SafeUrlFetchError(
          URL_IMPORT_ERROR_CODES.FETCH_FAILED,
          'Website returned an invalid redirect.'
        );
      }
      if (hop === maxRedirects) {
        throw new SafeUrlFetchError(
          URL_IMPORT_ERROR_CODES.FETCH_FAILED,
          'Too many redirects when loading the URL.'
        );
      }
      let nextUrlStr: string;
      try {
        nextUrlStr = new URL(location, currentUrl.toString()).toString();
      } catch {
        throw new SafeUrlFetchError(
          URL_IMPORT_ERROR_CODES.INVALID_URL,
          'Website redirected to an invalid URL.'
        );
      }
      currentUrl = validateExternalUrl(nextUrlStr);
      continue;
    }

    if (isBotChallengeResponse(res.statusCode, res.headers, res.body)) {
      throw new SafeUrlFetchError(
        URL_IMPORT_ERROR_CODES.SITE_BLOCKED_FETCH,
        'This website blocked automated access. Try a direct product page link or add items from photos instead.',
        res.statusCode
      );
    }

    if (res.statusCode < 200 || res.statusCode >= 300) {
      throw new SafeUrlFetchError(
        URL_IMPORT_ERROR_CODES.FETCH_FAILED,
        'Website returned status ' + res.statusCode + '.',
        res.statusCode
      );
    }

    return {
      finalUrl: currentUrl.toString(),
      statusCode: res.statusCode,
      contentType: res.headers['content-type'] || '',
      headers: res.headers,
      body: res.body,
    };
  }

  throw new SafeUrlFetchError(
    URL_IMPORT_ERROR_CODES.FETCH_FAILED,
    'Too many redirects when loading the URL.'
  );
}

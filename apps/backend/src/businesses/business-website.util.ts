import { BadRequestException } from '@nestjs/common';

export const BUSINESS_WEBSITE_MAX_LENGTH = 500;

const INVALID_WEBSITE = 'Website must be a valid http(s) URL, for example myremih.com';

/**
 * Normalizes an optional business website.
 * - blank / null → null (clears the website)
 * - "myremih.com" → "https://myremih.com/"
 * - only http(s) is accepted; any other scheme (javascript:, data:, ftp:, mailto: …) is rejected
 * - host must be a dotted domain; embedded credentials are rejected
 * - result is at most 500 characters
 */
export function normalizeBusinessWebsite(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') throw new BadRequestException(INVALID_WEBSITE);
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > BUSINESS_WEBSITE_MAX_LENGTH) {
    throw new BadRequestException(
      `Website must be at most ${BUSINESS_WEBSITE_MAX_LENGTH} characters`
    );
  }
  if (/\s/.test(trimmed)) throw new BadRequestException(INVALID_WEBSITE);

  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(trimmed)?.[1]?.toLowerCase();
  // "myremih.com:8080" has a colon but no scheme: the part before ":" is a host with a dot,
  // and what follows is a port.
  const looksLikeHostPort = scheme != null && scheme.includes('.');
  if (scheme && !looksLikeHostPort && scheme !== 'http' && scheme !== 'https') {
    throw new BadRequestException(INVALID_WEBSITE);
  }
  const hasHttpScheme = /^https?:\/\//i.test(trimmed);
  if ((scheme === 'http' || scheme === 'https') && !hasHttpScheme) {
    throw new BadRequestException(INVALID_WEBSITE);
  }
  if (trimmed.startsWith('//')) throw new BadRequestException(INVALID_WEBSITE);

  let url: URL;
  try {
    url = new URL(hasHttpScheme ? trimmed : `https://${trimmed}`);
  } catch {
    throw new BadRequestException(INVALID_WEBSITE);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new BadRequestException(INVALID_WEBSITE);
  }
  if (url.username || url.password) throw new BadRequestException(INVALID_WEBSITE);
  const host = url.hostname.toLowerCase();
  if (!host.includes('.') || host.startsWith('.') || host.endsWith('.') || !/(\.[a-z]{2,}|\.xn--[a-z0-9-]+)$/.test(host)) {
    throw new BadRequestException(INVALID_WEBSITE);
  }
  const normalized = url.toString();
  if (normalized.length > BUSINESS_WEBSITE_MAX_LENGTH) {
    throw new BadRequestException(
      `Website must be at most ${BUSINESS_WEBSITE_MAX_LENGTH} characters`
    );
  }
  return normalized;
}

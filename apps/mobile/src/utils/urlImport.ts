import type {
  UrlImportCandidate,
  UrlImportErrorCode,
} from '../types/business/urlImport';

export type TranslateFn = (key: string, defaultValue: string, options?: Record<string, unknown>) => string;

/**
 * Normalizes a pasted URL string. Adds https:// if no scheme is present.
 * Returns empty string if input is blank.
 */
export function normalizeUrlInput(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
    return trimmed;
  }
  return `https://${trimmed}`;
}

/**
 * Client-side sanity check for HTTP(S) URLs with a valid hostname.
 * Server still enforces full SSRF protection.
 */
export function isValidHttpUrl(raw: string): boolean {
  const normalized = normalizeUrlInput(raw);
  if (!normalized) return false;
  try {
    const parsed = new URL(normalized);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    if (!host || !host.includes('.')) return false;
    return true;
  } catch {
    return false;
  }
}

export function extractHostname(url: string | null | undefined): string {
  if (!url) return '';
  try {
    const normalized = normalizeUrlInput(url);
    return new URL(normalized).hostname.replace(/^www\./i, '');
  } catch {
    return url;
  }
}

export function isCandidateSelectable(candidate: UrlImportCandidate): boolean {
  return candidate.duplicateStatus !== 'exact';
}

export function getDefaultSelectedCandidateIds(
  candidates: ReadonlyArray<UrlImportCandidate>
): string[] {
  return candidates
    .filter((c) => isCandidateSelectable(c) && c.selectedByDefault)
    .map((c) => c.candidateId);
}

export function getSelectableCandidateIds(
  candidates: ReadonlyArray<UrlImportCandidate>
): string[] {
  return candidates
    .filter(isCandidateSelectable)
    .map((c) => c.candidateId);
}

export function toggleSelectAllCandidates(
  candidates: ReadonlyArray<UrlImportCandidate>,
  currentSelectedIds: ReadonlyArray<string>
): string[] {
  const selectable = getSelectableCandidateIds(candidates);
  const selectedSet = new Set(currentSelectedIds);
  const allSelected =
    selectable.length > 0 && selectable.every((id) => selectedSet.has(id));
  return allSelected ? [] : selectable;
}

export function toggleCandidateSelection(
  candidates: ReadonlyArray<UrlImportCandidate>,
  currentSelectedIds: ReadonlyArray<string>,
  candidateId: string
): string[] {
  const target = candidates.find((c) => c.candidateId === candidateId);
  if (!target || !isCandidateSelectable(target)) {
    return [...currentSelectedIds];
  }
  if (currentSelectedIds.includes(candidateId)) {
    return currentSelectedIds.filter((id) => id !== candidateId);
  }
  return [...currentSelectedIds, candidateId];
}

export function isImageUrlImported(
  image: { is_url_imported?: boolean | null } | null | undefined
): boolean {
  return image?.is_url_imported === true;
}

export function areAllItemImagesUrlImported(
  images: ReadonlyArray<{ is_url_imported?: boolean | null }> | null | undefined
): boolean {
  if (!images || images.length === 0) return false;
  return images.every((img) => img.is_url_imported === true);
}

const ERROR_DEFAULTS: Record<UrlImportErrorCode, { key: string; def: string }> = {
  INVALID_URL: {
    key: 'business.urlImport.errors.INVALID_URL',
    def: 'Enter a valid web page link starting with https://.',
  },
  BLOCKED_URL: {
    key: 'business.urlImport.errors.BLOCKED_URL',
    def: 'This link cannot be scanned. Use a public store or product page.',
  },
  SITE_BLOCKED_FETCH: {
    key: 'business.urlImport.errors.SITE_BLOCKED_FETCH',
    def: 'This website blocked automated reading or requires signing in. Try a direct product link or add from photos instead.',
  },
  FETCH_TIMEOUT: {
    key: 'business.urlImport.errors.FETCH_TIMEOUT',
    def: 'The page took too long to respond. Try again or add from photos instead.',
  },
  FETCH_FAILED: {
    key: 'business.urlImport.errors.FETCH_FAILED',
    def: 'We couldn’t open this link. Check the address and try again.',
  },
  RESPONSE_TOO_LARGE: {
    key: 'business.urlImport.errors.RESPONSE_TOO_LARGE',
    def: 'This page is too large to scan. Try a single product or smaller collection link.',
  },
  UNSUPPORTED_CONTENT_TYPE: {
    key: 'business.urlImport.errors.UNSUPPORTED_CONTENT_TYPE',
    def: 'This link doesn’t point to a web page. Paste a store or product page link.',
  },
  NO_PRODUCTS_FOUND: {
    key: 'business.urlImport.errors.NO_PRODUCTS_FOUND',
    def: 'We didn’t find any products on this page. Try a direct product link or add from photos instead.',
  },
  RATE_LIMITED: {
    key: 'business.urlImport.errors.RATE_LIMITED',
    def: 'You’ve scanned several links recently. Please wait a bit before scanning another page.',
  },
  SESSION_NOT_FOUND: {
    key: 'business.urlImport.errors.SESSION_NOT_FOUND',
    def: 'This scan session expired. Paste the link again to start a new scan.',
  },
  SESSION_NOT_READY: {
    key: 'business.urlImport.errors.SESSION_NOT_READY',
    def: 'The scan is still finishing. Please wait a moment and try again.',
  },
  IMAGE_DOWNLOAD_FAILED: {
    key: 'business.urlImport.errors.IMAGE_DOWNLOAD_FAILED',
    def: 'We couldn’t save this product’s photo from the source website.',
  },
  IMAGE_INVALID_FORMAT: {
    key: 'business.urlImport.errors.IMAGE_INVALID_FORMAT',
    def: 'This product’s photo format isn’t supported. Try replacing the photo or adding from photos.',
  },
  CREATE_FAILED: {
    key: 'business.urlImport.errors.CREATE_FAILED',
    def: 'We couldn’t create the draft for this product. Please try again.',
  },
};

export function getUrlImportRetryAfterSeconds(err: unknown): number | undefined {
  if (!err || typeof err !== 'object') return undefined;
  const e = err as { retryAfterSeconds?: unknown; data?: unknown };
  const nested =
    e.data && typeof e.data === 'object'
      ? (e.data as { retryAfterSeconds?: unknown }).retryAfterSeconds
      : undefined;
  for (const value of [e.retryAfterSeconds, nested]) {
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
      return value;
    }
  }
  return undefined;
}

export function localizeUrlImportError(
  code: string | null | undefined,
  fallbackMessage: string | null | undefined,
  t: TranslateFn,
  retryAfterSeconds?: number | null
): string {
  if (
    code === 'RATE_LIMITED' &&
    typeof retryAfterSeconds === 'number' &&
    Number.isFinite(retryAfterSeconds) &&
    retryAfterSeconds > 0
  ) {
    const minutes = Math.max(1, Math.ceil(retryAfterSeconds / 60));
    return t(
      'business.urlImport.errors.RATE_LIMITED_RETRY',
      'You’ve scanned several links recently. Try again in about {{minutes}} min.',
      { minutes }
    );
  }
  if (code && code in ERROR_DEFAULTS) {
    const entry = ERROR_DEFAULTS[code as UrlImportErrorCode];
    return t(entry.key, entry.def);
  }
  if (fallbackMessage && fallbackMessage.trim()) {
    return fallbackMessage.trim();
  }
  return t(
    'business.urlImport.errors.generic',
    'We couldn’t scan this page. Try another link or add from photos instead.'
  );
}

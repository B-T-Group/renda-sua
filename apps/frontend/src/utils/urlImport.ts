export const MAX_URL_IMPORT_PRODUCTS = 20;

export type UrlImportErrorCode =
  | 'INVALID_URL'
  | 'BLOCKED_URL'
  | 'SITE_BLOCKED_FETCH'
  | 'FETCH_TIMEOUT'
  | 'FETCH_FAILED'
  | 'RESPONSE_TOO_LARGE'
  | 'UNSUPPORTED_CONTENT_TYPE'
  | 'NO_PRODUCTS_FOUND'
  | 'RATE_LIMITED'
  | 'SESSION_NOT_FOUND'
  | 'SESSION_NOT_READY'
  | 'IMAGE_DOWNLOAD_FAILED'
  | 'IMAGE_INVALID_FORMAT'
  | 'CREATE_FAILED';

export type UrlImportDuplicateStatus = 'none' | 'exact' | 'similar';

export type UrlImportScanStatus = 'queued' | 'scanning' | 'ready' | 'failed';

export type UrlImportCreateStatus =
  | 'idle'
  | 'creating'
  | 'completed'
  | 'partial'
  | 'failed';

export interface UrlImportProductAttributes {
  weight?: number | null;
  weightUnit?: string | null;
  dimensions?: string | null;
  color?: string | null;
  model?: string | null;
  barcodeValues?: string[] | null;
  isSizeRequired?: boolean | null;
  isUsed?: boolean | null;
  isFoodItem?: boolean | null;
  isFragile?: boolean | null;
  isPerishable?: boolean | null;
  requiresSpecialHandling?: boolean | null;
}

export interface UrlImportCreatedDetails extends UrlImportProductAttributes {
  description: string;
  brand: string | null;
  categoryName: string;
  subCategoryName: string;
}

export interface UrlImportCandidate extends UrlImportProductAttributes {
  candidateId: string;
  name: string;
  description: string;
  brand: string | null;
  categoryName: string;
  subCategoryName: string;
  categoryHint: string | null;
  sku: string | null;
  productUrl: string | null;
  sourceImageUrl: string | null;
  previewPath: string | null;
  extractedPrice: number | null;
  extractedCurrency: string | null;
  businessCurrency: string;
  currencyMatch: boolean;
  prefillPrice: number | null;
  fingerprint: string;
  duplicateStatus: UrlImportDuplicateStatus;
  existingItemId: string | null;
  existingItemName: string | null;
  duplicateReason: 'provenance' | 'sku' | 'exact_name' | 'similar_name' | null;
  variantCount: number;
  selectedByDefault: boolean;
  enrichment?: { status: 'enriched' | 'fallback'; language: 'en' | 'fr' };
}

export interface UrlImportCreatedItemResult {
  candidateId: string;
  status: 'created' | 'skipped_duplicate' | 'failed';
  itemId?: string;
  imageId?: string;
  name?: string;
  sku?: string | null;
  error?: string;
  errorCode?: UrlImportErrorCode;
  details?: UrlImportCreatedDetails;
}

export interface UrlImportSession {
  sessionId: string;
  businessId: string;
  userId: string;
  sourceUrl: string;
  finalUrl: string | null;
  businessCurrency: string;
  status: UrlImportScanStatus;
  progress: number;
  stage: string;
  errorCode: UrlImportErrorCode | null;
  errorMessage: string | null;
  maxProducts: number;
  totalFoundBeforeCap: number;
  removedIntraPageDuplicates: number;
  truncatedByCap: boolean;
  aiCleanupAvailable: false;
  candidates: UrlImportCandidate[];
  createStatus: UrlImportCreateStatus;
  createProgress: number;
  createTotalSelected: number;
  createCompletedCount: number;
  createResults: UrlImportCreatedItemResult[];
  createdAt: string;
  updatedAt: string;
}

export interface UrlImportCreateStatusData {
  sessionId: string;
  createStatus: UrlImportCreateStatus;
  createProgress: number;
  createTotalSelected: number;
  createCompletedCount: number;
  createResults: UrlImportCreatedItemResult[];
  aiCleanupAvailable: false;
}

export interface CandidateCreateOverride {
  name?: string;
  price?: number;
}

const KNOWN_ERROR_CODES = new Set<UrlImportErrorCode>([
  'INVALID_URL',
  'BLOCKED_URL',
  'SITE_BLOCKED_FETCH',
  'FETCH_TIMEOUT',
  'FETCH_FAILED',
  'RESPONSE_TOO_LARGE',
  'UNSUPPORTED_CONTENT_TYPE',
  'NO_PRODUCTS_FOUND',
  'RATE_LIMITED',
  'SESSION_NOT_FOUND',
  'SESSION_NOT_READY',
  'IMAGE_DOWNLOAD_FAILED',
  'IMAGE_INVALID_FORMAT',
  'CREATE_FAILED',
]);

export type UrlValidationResult =
  | { ok: true; url: string; displayHost: string }
  | { ok: false; errorCode: 'INVALID_URL' };

/**
 * Normalizes and validates a merchant-pasted URL before sending it to the backend.
 * Accepts scheme-less domains (e.g. "akwastyle.com/new-arrivals") by prepending https://,
 * rejects non-HTTP(S) protocols and malformed hosts.
 */
export function normalizeAndValidateImportUrl(raw: string): UrlValidationResult {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) {
    return { ok: false, errorCode: 'INVALID_URL' };
  }

  // Reject explicit non-http(s) schemes like javascript:, file:, data:, ftp:
  const schemeMatch = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(trimmed);
  if (schemeMatch && !/^https?$/i.test(schemeMatch[1])) {
    return { ok: false, errorCode: 'INVALID_URL' };
  }

  const withScheme = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed.replace(/^\/+/, '')}`;

  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { ok: false, errorCode: 'INVALID_URL' };
    }
    const host = parsed.hostname.toLowerCase();
    if (!host || !host.includes('.') || host.startsWith('.') || host.endsWith('.')) {
      return { ok: false, errorCode: 'INVALID_URL' };
    }
    if (/\s/.test(trimmed)) {
      return { ok: false, errorCode: 'INVALID_URL' };
    }
    return {
      ok: true,
      url: parsed.toString(),
      displayHost: host.replace(/^www\./, ''),
    };
  } catch {
    return { ok: false, errorCode: 'INVALID_URL' };
  }
}

export function formatSourceUrlLabel(url: string | null | undefined): string {
  if (!url) return '';
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, '');
    const path = parsed.pathname && parsed.pathname !== '/' ? parsed.pathname : '';
    const combined = `${host}${path}`;
    return combined.length > 48 ? `${combined.slice(0, 45)}…` : combined;
  } catch {
    return url;
  }
}

export function isUrlImportErrorCode(value: unknown): value is UrlImportErrorCode {
  return typeof value === 'string' && KNOWN_ERROR_CODES.has(value as UrlImportErrorCode);
}

export function extractUrlImportErrorCode(err: unknown): UrlImportErrorCode | null {
  if (!err || typeof err !== 'object') return null;
  const maybeAxios = err as {
    response?: {
      status?: number;
      data?: {
        errorCode?: unknown;
        code?: unknown;
        message?: unknown;
      };
    };
    errorCode?: unknown;
  };

  if (isUrlImportErrorCode(maybeAxios.errorCode)) {
    return maybeAxios.errorCode;
  }

  const data = maybeAxios.response?.data;
  if (data) {
    if (isUrlImportErrorCode(data.errorCode)) return data.errorCode;
    if (isUrlImportErrorCode(data.code)) return data.code;
    if (data.message && typeof data.message === 'object') {
      const msgObj = data.message as { errorCode?: unknown; code?: unknown };
      if (isUrlImportErrorCode(msgObj.errorCode)) return msgObj.errorCode;
      if (isUrlImportErrorCode(msgObj.code)) return msgObj.code;
    }
  }

  if (maybeAxios.response?.status === 429) {
    return 'RATE_LIMITED';
  }
  return null;
}

export function extractUrlImportRetryAfterSeconds(err: unknown): number | undefined {
  if (!err || typeof err !== 'object') return undefined;
  const e = err as {
    retryAfterSeconds?: unknown;
    response?: { data?: unknown };
  };
  const data = e.response?.data;
  const body =
    data && typeof data === 'object'
      ? (data as { retryAfterSeconds?: unknown; message?: unknown })
      : undefined;
  const nested =
    body?.message && typeof body.message === 'object'
      ? (body.message as { retryAfterSeconds?: unknown }).retryAfterSeconds
      : undefined;
  for (const value of [body?.retryAfterSeconds, nested, e.retryAfterSeconds]) {
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
      return value;
    }
  }
  return undefined;
}

export function isCandidateSelectable(candidate: UrlImportCandidate): boolean {
  return candidate.duplicateStatus !== 'exact';
}

export function buildInitialSelection(candidates: UrlImportCandidate[]): string[] {
  return candidates
    .filter((c) => isCandidateSelectable(c) && c.selectedByDefault)
    .map((c) => c.candidateId);
}

export function countDuplicateCandidates(candidates: UrlImportCandidate[]): number {
  return candidates.filter((c) => c.duplicateStatus === 'exact').length;
}

export function resolveCandidatePrice(
  candidate: UrlImportCandidate,
  priceOverrides: Record<string, string>
): number | null {
  const rawOverride = priceOverrides[candidate.candidateId];
  if (rawOverride != null && rawOverride.trim() !== '') {
    const parsed = Number.parseFloat(rawOverride.replace(',', '.'));
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }
    return null;
  }
  if (
    candidate.currencyMatch &&
    candidate.prefillPrice != null &&
    Number.isFinite(candidate.prefillPrice) &&
    candidate.prefillPrice > 0
  ) {
    return candidate.prefillPrice;
  }
  return null;
}

export function buildCreateOverrides(
  selectedIds: string[],
  candidates: UrlImportCandidate[],
  priceOverrides: Record<string, string>
): Record<string, CandidateCreateOverride> | undefined {
  const candidateMap = new Map(candidates.map((c) => [c.candidateId, c]));
  const overrides: Record<string, CandidateCreateOverride> = {};
  for (const id of selectedIds) {
    const candidate = candidateMap.get(id);
    if (!candidate) continue;
    const rawOverride = priceOverrides[id];
    if (rawOverride != null && rawOverride.trim() !== '') {
      const parsed = Number.parseFloat(rawOverride.replace(',', '.'));
      if (Number.isFinite(parsed) && parsed > 0) {
        overrides[id] = { price: parsed };
      }
    }
  }
  return Object.keys(overrides).length > 0 ? overrides : undefined;
}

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
  createdAt?: string;
  updatedAt?: string;
}

export interface UrlImportScanStartData {
  sessionId: string;
  status: UrlImportScanStatus;
  maxProducts: number;
}

export interface UrlImportCreateStartData {
  sessionId: string;
  createStatus: UrlImportCreateStatus;
  totalSelected: number;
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

export interface UrlImportCandidateOverride {
  name?: string;
  price?: number;
}

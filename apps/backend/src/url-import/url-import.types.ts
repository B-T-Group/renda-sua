import type { UrlImportErrorCode } from './url-import.constants';

export type UrlImportDuplicateStatus = 'none' | 'exact' | 'similar';

export type UrlImportScanStatus = 'queued' | 'scanning' | 'ready' | 'failed';

export type UrlImportCreateStatus =
  | 'idle'
  | 'creating'
  | 'completed'
  | 'partial'
  | 'failed';

export interface ExtractedRawProduct {
  name: string;
  description?: string | null;
  brand?: string | null;
  categoryHint?: string | null;
  sku?: string | null;
  productUrl?: string | null;
  imageUrl?: string | null;
  price?: number | null;
  currency?: string | null;
  source: 'shopify_json' | 'shopify_html' | 'json_ld' | 'woocommerce' | 'opengraph' | 'ai';
}

export interface UrlImportCandidate {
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
  /** Relative API path for SSRF-safe server-proxied preview thumbnail. */
  previewPath: string | null;
  extractedPrice: number | null;
  extractedCurrency: string | null;
  businessCurrency: string;
  currencyMatch: boolean;
  /** Set ONLY when currencyMatch is true and extractedPrice > 0; otherwise null. */
  prefillPrice: number | null;
  fingerprint: string;
  duplicateStatus: UrlImportDuplicateStatus;
  existingItemId: string | null;
  existingItemName: string | null;
  duplicateReason: 'provenance' | 'sku' | 'exact_name' | 'similar_name' | null;
  variantCount: number;
  selectedByDefault: boolean;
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

export interface ExistingCatalogItem {
  id: string;
  name: string;
  normalized_name?: string | null;
  sku?: string | null;
}

export interface ExistingProvenanceRow {
  fingerprint: string;
  item_id: string | null;
  sku?: string | null;
  extracted_name?: string | null;
}

export interface CategoryTreeNode {
  id: number;
  name: string;
  item_sub_categories: Array<{
    id: number;
    name: string;
    item_category_id: number;
  }>;
}

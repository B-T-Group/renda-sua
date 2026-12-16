import { VALIDATION_CODES } from '../image-validation/types/image-validation.types';

export const OPENAI_IMAGE_CLEANUP_MODEL_CONFIG_KEY =
  'openai_image_cleanup_model';

/**
 * Default Images Edits model.
 * OpenAI shuts down gpt-image-2 on 2027-02-10; flare is the recommended
 * successor for existing gpt-image-2 workflows (speed-first).
 */
export const DEFAULT_OPENAI_IMAGE_CLEANUP_MODEL =
  'gpt-image-2.6-flare' as const;

export type OpenAiImageCleanupModel =
  | 'gpt-image-2.6-flare'
  | 'gpt-image-2.6-sunburst';

export type CleanupRouteDecision = 'skip' | OpenAiImageCleanupModel;

/** Codes that warrant an OpenAI image edit (not DUPLICATE_IMAGE alone). */
export const CLEANUP_WORTHY_CODES = new Set<string>([
  VALIDATION_CODES.CLUTTERED_BACKGROUND,
  VALIDATION_CODES.POOR_LIGHTING,
  VALIDATION_CODES.TOO_MUCH_TEXT,
  VALIDATION_CODES.PRODUCT_TOO_SMALL,
  VALIDATION_CODES.LOW_RESOLUTION,
  VALIDATION_CODES.IMAGE_BLURRY,
]);

const LEGACY_CLEANUP_MODELS = new Set([
  'gpt-image-1',
  'gpt-image-1-mini',
  'gpt-image-1.5',
  'gpt-image-2',
  'gpt-image-2-2026-04-21',
  'gpt-image-2.5-flare',
  'gpt-image-2.5-sunburst',
]);

/**
 * Parse admin config into a cleanup model.
 * Legacy gpt-image-1* / gpt-image-2 ids remap to gpt-image-2.6-flare.
 */
export function parseOpenAiImageCleanupModel(
  value: string | null | undefined
): OpenAiImageCleanupModel {
  const trimmed = value?.trim();
  if (trimmed === 'gpt-image-2.6-flare') return 'gpt-image-2.6-flare';
  if (trimmed === 'gpt-image-2.6-sunburst') return 'gpt-image-2.6-sunburst';
  if (trimmed && LEGACY_CLEANUP_MODELS.has(trimmed)) {
    return DEFAULT_OPENAI_IMAGE_CLEANUP_MODEL;
  }
  return DEFAULT_OPENAI_IMAGE_CLEANUP_MODEL;
}

export function extractValidationCodes(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((entry) => {
      if (entry && typeof entry === 'object' && 'code' in entry) {
        return String((entry as { code: unknown }).code);
      }
      return null;
    })
    .filter((code): code is string => !!code);
}

/**
 * Decide whether to skip cleanup or which Images model to use.
 * Uses the admin-configured model (default gpt-image-2.6-flare).
 * When `explicitRequest` is true (merchant opted in / tapped Enhance), catalog-ready
 * skip is disabled because local validators cannot detect clutter/text/size issues.
 */
export function routeCleanupModel(input: {
  adminDefaultModel: OpenAiImageCleanupModel;
  issueCodes: string[];
  errorCodes?: string[];
  qualityScore?: number | null;
  width?: number | null;
  height?: number | null;
  /** User-initiated cleanup — still edit when no local cleanup codes are present. */
  explicitRequest?: boolean;
}): CleanupRouteDecision {
  const codes = [...new Set(input.issueCodes)];
  const errors = [...new Set(input.errorCodes ?? [])];
  if (errors.includes(VALIDATION_CODES.INAPPROPRIATE_CONTENT)) {
    return 'skip';
  }
  if (codes.includes(VALIDATION_CODES.INAPPROPRIATE_CONTENT)) {
    return 'skip';
  }
  const needsCleanup = codes.some((c) => CLEANUP_WORTHY_CODES.has(c));
  if (!needsCleanup) {
    if (input.explicitRequest) {
      return pickModel(input.adminDefaultModel, codes);
    }
    return 'skip';
  }
  return pickModel(input.adminDefaultModel, codes);
}

function pickModel(
  adminDefaultModel: OpenAiImageCleanupModel,
  _codes: string[]
): OpenAiImageCleanupModel {
  return adminDefaultModel;
}

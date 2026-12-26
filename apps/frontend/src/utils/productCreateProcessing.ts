/** Stage keys for the product-create processing screen. */
export type ProcessingStageKey =
  | 'upload'
  | 'thumbnails'
  | 'draft'
  | 'optimize'
  | 'cleanup'
  | 'analyze'
  | 'details';

export type ProcessingStageStatus =
  | 'pending'
  | 'active'
  | 'done'
  | 'error'
  | 'skipped';

export interface ProcessingStageState {
  key: ProcessingStageKey;
  status: ProcessingStageStatus;
  detail?: string;
}

export const PROCESSING_TIMEOUTS_MS = {
  uploadOverall: 90_000,
  draft: 45_000,
  cleanup: 15_000,
  analyze: 45_000,
  /** Must cover the sum of stage budgets so healthy runs are not cut short. */
  overall: 210_000,
} as const;

/** Minimum visible duration for paced UX stages (ms). */
export const PACED_STAGE_MS: Partial<Record<ProcessingStageKey, number>> = {
  thumbnails: 1100,
  optimize: 900,
  details: 800,
};

export function initialProcessingStages(
  includeCleanup: boolean
): ProcessingStageState[] {
  const stages: ProcessingStageState[] = [
    { key: 'upload', status: 'pending' },
    { key: 'thumbnails', status: 'pending' },
    { key: 'draft', status: 'pending' },
    { key: 'optimize', status: 'pending' },
  ];
  if (includeCleanup) {
    stages.push({ key: 'cleanup', status: 'pending' });
  } else {
    stages.push({ key: 'cleanup', status: 'skipped' });
  }
  stages.push({ key: 'analyze', status: 'pending' });
  stages.push({ key: 'details', status: 'pending' });
  return stages;
}

export function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  label: string
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`${label} timed out`)),
      ms
    );
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err: unknown) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

/** Backend limit for `hint` on `/ai/image-item-suggestions`. */
export const AUTOFILL_HINT_MAX = 200;

/**
 * True when the AI could not reliably autofill from the photo alone
 * (failed request, missing name, or low confidence on the item name).
 */
export function needsExtraDetailsForAutofill(
  suggestions:
    | {
        name?: string | null;
        confidence?: { name?: 'high' | 'medium' | 'low' } | null;
      }
    | null
    | undefined
): boolean {
  if (!suggestions) return true;
  if (!suggestions.name?.trim()) return true;
  return suggestions.confidence?.name === 'low';
}

/**
 * Combine merchant-provided item name and optional extra details into a
 * trimmed hint within the backend 200-char limit.
 */
export function buildAutofillHint(
  name: string,
  extraDetails?: string
): string | undefined {
  const cleanName = name.trim().replace(/\s+/g, ' ');
  const cleanDetails = (extraDetails ?? '').trim().replace(/\s+/g, ' ');
  const combined =
    cleanName && cleanDetails
      ? `${cleanName} — ${cleanDetails}`
      : cleanName || cleanDetails;
  if (!combined) return undefined;
  return combined.slice(0, AUTOFILL_HINT_MAX).trim();
}

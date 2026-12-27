import type {
  UrlImportCandidate,
  UrlImportCreatedItemResult,
  UrlImportSession,
} from '../types/business/urlImport';

export const URL_IMPORT_ENRICH_TIMEOUT_MS = 70_000;
export type UrlImportLanguage = 'en' | 'fr';
export const URL_IMPORT_WEIGHT_UNITS = ['g', 'kg', 'lb', 'oz'] as const;

export function urlImportLanguage(language?: string | null): UrlImportLanguage {
  return language?.toLowerCase().startsWith('fr') ? 'fr' : 'en';
}

export interface UrlImportAttributeForm {
  weight: string;
  weightUnit: string;
  dimensions: string;
  color: string;
  model: string;
  isUsed: boolean | null;
  isFragile: boolean;
  isPerishable: boolean;
  requiresSpecialHandling: boolean;
}

export function initialUrlImportAttributes(
  candidate?: Partial<UrlImportCandidate> | null
): UrlImportAttributeForm {
  return {
    weight: candidate?.weight != null ? String(candidate.weight) : '',
    weightUnit: candidate?.weightUnit || 'g',
    dimensions: candidate?.dimensions || '',
    color: candidate?.color || '',
    model: candidate?.model || '',
    isUsed: typeof candidate?.isUsed === 'boolean' ? candidate.isUsed : null,
    isFragile: candidate?.isFragile === true,
    isPerishable: candidate?.isPerishable === true,
    requiresSpecialHandling: candidate?.requiresSpecialHandling === true,
  };
}

export function parseUrlImportWeight(value: string): number | null | undefined {
  const text = value.trim().replace(',', '.');
  if (!text) return null;
  const n = Number(text);
  if (!Number.isFinite(n) || n <= 0 || n > 99_999_999.99) return undefined;
  return Math.round(n * 100) / 100 || undefined;
}

/** Only send attributes the merchant changed, preserving the saved draft otherwise. */
export function changedUrlImportAttributes(
  form: UrlImportAttributeForm,
  candidate?: Partial<UrlImportCandidate> | null
): {
  weight?: number | null;
  weight_unit?: string | null;
  dimensions?: string | null;
  color?: string | null;
  model?: string | null;
  is_used?: boolean;
  is_fragile?: boolean;
  is_perishable?: boolean;
  requires_special_handling?: boolean;
} {
  const initial = initialUrlImportAttributes(candidate);
  const out: ReturnType<typeof changedUrlImportAttributes> = {};
  const weight = parseUrlImportWeight(form.weight);
  if (
    form.weight.trim() !== initial.weight ||
    (form.weight.trim() !== '' && form.weightUnit !== initial.weightUnit)
  ) {
    if (weight !== undefined) {
      out.weight = weight;
      out.weight_unit = weight == null ? null : form.weightUnit || 'g';
    }
  }
  if (form.dimensions.trim() !== initial.dimensions.trim()) {
    out.dimensions = form.dimensions.trim() || null;
  }
  if (form.color.trim() !== initial.color.trim()) {
    out.color = form.color.trim() || null;
  }
  if (form.model.trim() !== initial.model.trim()) {
    out.model = form.model.trim() || null;
  }
  if (form.isUsed !== initial.isUsed && typeof form.isUsed === 'boolean') {
    out.is_used = form.isUsed;
  }
  if (form.isFragile !== initial.isFragile) out.is_fragile = form.isFragile;
  if (form.isPerishable !== initial.isPerishable)
    out.is_perishable = form.isPerishable;
  if (form.requiresSpecialHandling !== initial.requiresSpecialHandling)
    out.requires_special_handling = form.requiresSpecialHandling;
  return out;
}

export function mergeUrlImportEnrichment(
  session: UrlImportSession,
  selectedIds: string[],
  response:
    | {
        success?: boolean;
        data?: {
          session?: UrlImportSession;
          candidates?: UrlImportCandidate[];
        };
      }
    | null
    | undefined
): UrlImportSession {
  const candidates = response?.data?.candidates;
  if (
    !response?.success ||
    !Array.isArray(candidates) ||
    response.data?.session?.sessionId !== session.sessionId
  ) {
    throw new Error('Invalid product autofill response');
  }
  const selected = new Set(selectedIds);
  const byId = new Map(
    candidates
      .filter((c) => c && selected.has(c.candidateId))
      .map((c) => [c.candidateId, c])
  );
  return {
    ...session,
    candidates: session.candidates.map((c) => {
      const enriched = byId.get(c.candidateId);
      return enriched ? { ...c, ...enriched } : c;
    }),
  };
}

/** Use the values actually saved on the draft, including partial results after a timeout. */
export function urlImportCandidateForResult(
  candidate: UrlImportCandidate | undefined,
  result: UrlImportCreatedItemResult
): UrlImportCandidate | undefined {
  if (!candidate) return undefined;
  return result.details ? { ...candidate, ...result.details } : candidate;
}

export async function withUrlImportTimeout<T>(
  run: (signal: AbortSignal) => Promise<T>,
  timeoutMs = URL_IMPORT_ENRICH_TIMEOUT_MS
): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      run(controller.signal),
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new Error('Product autofill timed out'));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

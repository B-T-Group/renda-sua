export const VEO_REEL_TIER_CONFIG_KEY = 'veo_reel_tier';

export type VeoReelTier = 'fast' | 'standard';

/** Gemini Omni Flash — replacement for shut-down Veo 3.1 Preview. */
export const DEFAULT_OMNI_REEL_MODEL = 'gemini-omni-1.2-flash' as const;

export const VEO_REEL_MODEL_BY_TIER: Record<VeoReelTier, string> = {
  fast: DEFAULT_OMNI_REEL_MODEL,
  standard: DEFAULT_OMNI_REEL_MODEL,
};

export const DEFAULT_VEO_REEL_TIER: VeoReelTier = 'fast';

/**
 * Accepts only fast/standard. Unknown values (including legacy "lite") map to fast.
 */
export function parseVeoReelTier(
  value: string | null | undefined
): VeoReelTier {
  const trimmed = value?.trim().toLowerCase();
  if (trimmed === 'fast') return 'fast';
  if (trimmed === 'standard') return 'standard';
  return DEFAULT_VEO_REEL_TIER;
}

/**
 * Resolve the Google reel video model id.
 * Precedence: explicit model override > tier (request/DB/env) > Omni default.
 * Legacy veo-* overrides remap to Omni (Veo preview shut down Oct 2026).
 */
export function resolveVeoReelModel(params: {
  modelOverride?: string | null;
  tierOverride?: string | null;
  envTier?: string | null;
}): string {
  const model = params.modelOverride?.trim();
  if (model) {
    if (/^veo-/i.test(model)) return DEFAULT_OMNI_REEL_MODEL;
    return model;
  }
  const tier = parseVeoReelTier(params.tierOverride ?? params.envTier);
  return VEO_REEL_MODEL_BY_TIER[tier];
}

/**
 * Kept for callers that still pass personGeneration.
 * Omni Interactions does not use this field; Veo 3 historically required allow_adult.
 */
export function resolveVeoPersonGeneration(
  model: string
): 'allow_adult' | 'dont_allow' {
  if (/veo-2/i.test(model)) return 'dont_allow';
  return 'allow_adult';
}

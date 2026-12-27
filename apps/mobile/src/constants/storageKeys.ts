/**
 * Central AsyncStorage key registry. Prefer these constants over inline strings
 * when adding new persisted state.
 */

export const STORAGE_KEYS = {
  ftue: '@RendasuaAgent:ftue:v1',
  firstOrderJourney: '@RendasuaAgent:firstOrderJourney:v1',
  rsAnonymousId: '@RendasuaAgent:rs_anon_id',
  contactNudgeDismissed: '@RendasuaAgent:nudge:contactDismissed',
  agentWentAvailable: '@RendasuaAgent:ftue:agentWentAvailable',
  agentActivation: '@RendasuaAgent:ftue:agentActivation',
  shoppingCart: '@RendasuaAgent:shoppingCart',
  language: '@BTGroupe:language',
  /** Soft store-update dismiss — stores the recommended version that was dismissed. */
  storeUpdateDismissedRecommended: '@RendasuaAgent:storeUpdate:dismissedRecommended',
  /** Opaque deferred-signup attempt id — held until OTP verification completes. */
  pendingSignupAttemptId: '@RendasuaAgent:pendingSignupAttemptId',
  /** Post-signup welcome state (promo + persona) — survives restart until welcome dismissed. */
  pendingSignupWelcome: '@RendasuaAgent:pendingSignupWelcome',
  /** After welcome, show campaign store-credit screens until dismissed. */
  pendingSignupCredits: '@RendasuaAgent:pendingSignupCredits',
  /** What the pre-signup personalise step captured (store name, first name or city). Cleared after signup. */
  ftueSignupPrefill: '@RendasuaAgent:ftue:signupPrefill:v1',
} as const;

import type { ThemeColors } from '../theme/colors';

/**
 * "Mark ready" is the one step that is the business's own move on every live order
 * (the kitchen or the shelf), so it gets its own colour: Rendasua gold with dark ink.
 * Blue stays for Accept / Confirm and other primary actions; red for decline / cancel.
 * Gold + ink is about 10:1 (WCAG AAA for text); the label also says what the button does,
 * so the colour is never the only signal.
 */
export const READY_ACTION_IDS: readonly string[] = ['completePreparation'];

export function isReadyActionId(id: string | null | undefined): boolean {
  return !!id && READY_ACTION_IDS.includes(id);
}

/** Home "Needs you" CTA keys end in the action: business.dashboard.activeOrders.cta.markReady. */
export function isReadyCtaKey(ctaKey: string | null | undefined): boolean {
  return !!ctaKey && ctaKey.split('.').pop() === 'markReady';
}

export interface ReadyButtonColors {
  background: string;
  text: string;
  /** A thin darker edge so the gold button still reads on a white card. */
  border: string;
}

export function readyButtonColors(colors: Pick<ThemeColors, 'accent'>): ReadyButtonColors {
  return {
    background: colors.accent.main,
    text: colors.accent.ink,
    border: colors.accent.text,
  };
}

/** Viewports shorter than this get a tighter chooser so all four goals stay on screen. */
export const CHOOSER_COMPACT_MAX_HEIGHT = 700;

/** iPhone SE 1 (568) and SE 2/3 (667) compact; 390×844 and larger stay comfortable. */
export function isChooserCompact(height: number): boolean {
  return height < CHOOSER_COMPACT_MAX_HEIGHT;
}

export const INTENT_CARD_LAYOUT = {
  comfortable: {
    minHeight: 80,
    paddingVertical: 16,
    paddingHorizontal: 16,
    gap: 16,
    icon: 52,
    iconGlyph: 28,
    chevron: 24,
    subtitleFontSize: 14,
    subtitleLineHeight: 20,
  },
  compact: {
    minHeight: 56,
    paddingVertical: 8,
    paddingHorizontal: 12,
    gap: 12,
    icon: 40,
    iconGlyph: 22,
    chevron: 20,
    subtitleFontSize: 13,
    subtitleLineHeight: 16,
  },
} as const;

export function intentCardLayout(compact: boolean) {
  return compact ? INTENT_CARD_LAYOUT.compact : INTENT_CARD_LAYOUT.comfortable;
}

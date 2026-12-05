import { describe, expect, it } from 'vitest';
import { CHOOSER_COMPACT_MAX_HEIGHT, INTENT_CARD_LAYOUT, isChooserCompact } from './chooserLayout';

describe('chooser compact layout', () => {
  it('compacts short phones and leaves normal phones comfortable', () => {
    expect(isChooserCompact(320)).toBe(true);
    expect(isChooserCompact(568)).toBe(true);
    expect(isChooserCompact(667)).toBe(true);
    expect(isChooserCompact(CHOOSER_COMPACT_MAX_HEIGHT)).toBe(false);
    expect(isChooserCompact(844)).toBe(false);
  });

  it('keeps compact cards at least 44pt tall and comfortable cards roomier', () => {
    expect(INTENT_CARD_LAYOUT.compact.minHeight).toBeGreaterThanOrEqual(44);
    expect(INTENT_CARD_LAYOUT.comfortable.minHeight).toBeGreaterThan(
      INTENT_CARD_LAYOUT.compact.minHeight
    );
  });
});

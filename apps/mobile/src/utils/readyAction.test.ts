import { describe, expect, it } from 'vitest';
import { lightColors, darkColors } from '../theme/colors';
import { isReadyActionId, isReadyCtaKey, readyButtonColors } from './readyAction';

function luminance(hex: string): number {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = c.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe('readyAction', () => {
  it('marks only the prepare step as the Mark ready action', () => {
    expect(isReadyActionId('completePreparation')).toBe(true);
    for (const id of ['confirm', 'cancel', 'completeOrder', 'pickupFollowUp', 'markShipped', '', null, undefined]) {
      expect(isReadyActionId(id as string)).toBe(false);
    }
  });

  it('recognises the Home Needs you Mark ready CTA only', () => {
    expect(isReadyCtaKey('business.dashboard.activeOrders.cta.markReady')).toBe(true);
    expect(isReadyCtaKey('business.dashboard.activeOrders.cta.accept')).toBe(false);
    expect(isReadyCtaKey('business.dashboard.activeOrders.cta.confirmPickup')).toBe(false);
    expect(isReadyCtaKey(undefined)).toBe(false);
  });

  it('uses brand gold with dark ink, never purple, and passes WCAG AA for text in both themes', () => {
    for (const palette of [lightColors, darkColors]) {
      const c = readyButtonColors(palette);
      expect(c.background.toLowerCase()).toBe('#f5b91e');
      expect(contrast(c.background, c.text)).toBeGreaterThanOrEqual(7);
      expect(c.background).not.toBe(palette.primary.main);
    }
  });

  it('is clearly different from the blue Accept button', () => {
    expect(contrast(lightColors.accent.main, lightColors.primary.main)).toBeGreaterThan(3);
  });
});

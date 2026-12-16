import { PERSONA_HEADER_COLORS } from '../constants/personaTheme';
import { brandTokens } from './brandTokens';
import { theme } from './theme';
import { spacing, swiftRadius, transitions } from './themeUtils';

const channelLuminance = (channel: number) => {
  const c = channel / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

const relativeLuminance = (hex: string) => {
  const value = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) =>
    parseInt(value.slice(i, i + 2), 16)
  );
  return (
    0.2126 * channelLuminance(r) +
    0.7152 * channelLuminance(g) +
    0.0722 * channelLuminance(b)
  );
};

const contrastRatio = (foreground: string, background: string) => {
  const a = relativeLuminance(foreground);
  const b = relativeLuminance(background);
  const [lighter, darker] = a > b ? [a, b] : [b, a];
  return (lighter + 0.05) / (darker + 0.05);
};

describe('logo brand palette', () => {
  it('exposes the approved brand tokens on the MUI palette', () => {
    expect(theme.palette.primary.main).toBe('#0A4FB5');
    expect(theme.palette.secondary.main).toBe('#0B2E6F');
    expect(theme.palette.cta.main).toBe('#0B7A3B');
    expect(theme.palette.cta.soft).toBe('#DCF5E5');
    expect(theme.palette.success.main).toBe('#0F766E');
    expect(theme.palette.success.main).not.toBe(theme.palette.cta.main);
    expect(theme.palette.error.main).toBe('#B91C1C');
    expect(theme.palette.warning.main).toBe('#B45309');
    expect(theme.palette.background.default).toBe('#FAF9F7');
    expect(theme.palette.background.paper).toBe('#FFFFFF');
    expect(theme.palette.text.primary).toBe('#0F172A');
    expect(theme.palette.text.secondary).toBe('#64748B');
  });

  it.each([
    ['primary', brandTokens.primary],
    ['secondary', brandTokens.secondary],
    ['cta', brandTokens.cta],
    ['success', brandTokens.success],
    ['error', brandTokens.error],
    ['warning', brandTokens.warning],
    ['info', brandTokens.info],
  ])('keeps white text on filled %s above 4.5:1', (_name, token) => {
    expect(contrastRatio(token.contrastText, token.main)).toBeGreaterThanOrEqual(
      4.5
    );
  });

  it('keeps muted text readable on the app background', () => {
    expect(
      contrastRatio(brandTokens.text.muted, brandTokens.surface.background)
    ).toBeGreaterThanOrEqual(4.5);
  });

  it('gives prices a tabular role and shares motion with mobile', () => {
    expect(theme.typography.price.fontWeight).toBe(700);
    expect(theme.typography.price.fontVariantNumeric).toBe('tabular-nums');
    expect(theme.typography.priceLarge.fontWeight).toBe(700);
    expect(String(theme.typography.priceLarge.fontSize)).toBe('1.75rem');
    expect(transitions.fast.startsWith('120ms')).toBe(true);
    expect(transitions.normal.startsWith('200ms')).toBe(true);
    expect(transitions.slow.startsWith('320ms')).toBe(true);
    expect(spacing.s20).toBe(20);
    expect(brandTokens.surface.input).toBe('#F4F1EC');
    expect(brandTokens.surface.borderStrong).toBe('#D0C9BE');
    expect(theme.typography.fontFamily).toContain('Inter Variable');
    expect(String(theme.typography.h1.fontFamily)).toContain('Sora Variable');
    expect(String(theme.typography.h4.fontFamily)).toContain('Sora Variable');
    expect(String(theme.typography.display.fontFamily)).toContain('Sora Variable');
    expect(String(theme.typography.h1.fontFamily)).not.toContain('Poppins');
    // Small headings, body and prices stay Inter.
    expect(String(theme.typography.h6.fontFamily ?? theme.typography.fontFamily)).toContain('Inter Variable');
    expect(String(theme.typography.fontFamily)).not.toContain('Sora');
    expect(
      (theme.components?.MuiDialogTitle?.styleOverrides?.root as { fontFamily?: string })
        ?.fontFamily
    ).toContain('Inter Variable');
  });

  it('adds the gold accent as a fill with ink text, never gold text on white', () => {
    expect(theme.palette.accent.main).toBe('#F5B91E');
    expect(contrastRatio(brandTokens.accent.contrastText, brandTokens.accent.main)).toBeGreaterThanOrEqual(7);
    expect(contrastRatio(brandTokens.accent.text, brandTokens.surface.background)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(brandTokens.accent.text, brandTokens.accent.tint)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(brandTokens.accent.main, brandTokens.surface.paper)).toBeLessThan(3);
  });

  it('leans cards and buttons forward (large top-left and bottom-right corners)', () => {
    expect(swiftRadius.card).toBe('22px 8px 22px 8px');
    expect(swiftRadius.button).toBe('14px 6px 14px 6px');
    const card = theme.components?.MuiCard?.styleOverrides?.root as { borderRadius?: string };
    const button = theme.components?.MuiButton?.styleOverrides?.root as { borderRadius?: string };
    expect(card.borderRadius).toBe(swiftRadius.card);
    expect(button.borderRadius).toBe(swiftRadius.button);
    const chip = theme.components?.MuiChip?.styleOverrides?.root as { borderRadius?: number };
    expect(chip.borderRadius).toBe(999);
  });

  it('maps persona chrome to client blue, agent navy and business green', () => {
    expect(PERSONA_HEADER_COLORS.client.main).toBe(brandTokens.primary.main);
    expect(PERSONA_HEADER_COLORS.agent.main).toBe(brandTokens.secondary.main);
    expect(PERSONA_HEADER_COLORS.business.main).toBe(brandTokens.cta.dark);
  });
});

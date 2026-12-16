import { MD3DarkTheme, MD3LightTheme, configureFonts } from 'react-native-paper';
import { darkColors, lightColors, type ThemeColors } from './colors';
import { paperRoundness } from './spacing';
import { withBrandPaperFonts } from './fonts';

/** Inter typescale for every Paper Text, Dialog, Portal and Button. Shared by light and dark. */
const paperFonts = withBrandPaperFonts(configureFonts());

function buildPaperTheme(base: typeof MD3LightTheme, palette: ThemeColors) {
  return {
    ...base,
    roundness: paperRoundness,
    fonts: paperFonts,
    colors: {
      ...base.colors,
      primary: palette.primary.main,
      onPrimary: palette.primary.contrast,
      primaryContainer: palette.primaryTint,
      onPrimaryContainer: palette.primary.dark,
      secondary: palette.secondary.main,
      onSecondary: palette.secondary.contrast,
      // SegmentedButtons use secondaryContainer for the selected segment.
      // Keep it on the brand blue tint so MD3's default purple never shows.
      secondaryContainer: palette.primaryTint,
      onSecondaryContainer: palette.primary.dark,
      tertiary: palette.info.main,
      onTertiary: palette.onDark,
      tertiaryContainer: palette.infoTint,
      onTertiaryContainer: palette.info.dark,
      error: palette.error.main,
      onError: palette.onDark,
      background: palette.pageBackground,
      surface: palette.surface,
      surfaceVariant: palette.surfaceElevated,
      onSurface: palette.text.primary,
      onSurfaceVariant: palette.text.secondary,
      outline: palette.divider,
      surfaceDisabled: palette.disabled,
      onSurfaceDisabled: palette.disabledText,
      elevation: {
        ...base.colors.elevation,
        level1: palette.surface,
        level2: palette.surfaceElevated,
        level3: palette.surfaceElevated,
        level4: palette.surfaceElevated,
        level5: palette.surfaceElevated,
      },
    },
  };
}

export function createPaperTheme(palette: ThemeColors, isDark: boolean) {
  return buildPaperTheme(isDark ? MD3DarkTheme : MD3LightTheme, palette);
}

/** Default light Paper theme (static). Prefer createPaperTheme with active palette. */
export const paperTheme = createPaperTheme(lightColors, false);

export const paperDarkTheme = createPaperTheme(darkColors, true);

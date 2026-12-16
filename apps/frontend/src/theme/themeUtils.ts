import { alpha, Theme } from '@mui/material/styles';
import { brandTokens } from './brandTokens';

/**
 * Theme utilities for consistent styling across the application
 * These utilities help avoid hardcoded values and promote theme-based styling
 */

// Spacing utilities
/** 4, 8, 12, 16, 20, 24, 32, 40, 48, 64. Legacy keys keep their values. */
export const spacing = {
  xs: 4,
  sm: 8,
  s12: 12,
  md: 16,
  s20: 20,
  lg: 24,
  xl: 32,
  s40: 40,
  xxl: 48,
  xxxl: 64,
} as const;

// Border radius utilities
/**
 * Sillage corners: cards and buttons lean forward, like the cat in the logo.
 * Large on the top-left and bottom-right, small on the other two (CSS order: TL TR BR BL).
 */
export const swiftRadius = {
  card: '22px 8px 22px 8px',
  button: '14px 6px 14px 6px',
} as const;

export const borderRadius = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 12,
  xl: 16,
  xxl: 16,
  chip: 8,
  button: 12,
  card: 16,
  input: 12,
  round: '50%',
} as const;

// Shadow utilities
const resting = '0px 1px 2px rgba(15, 23, 42, 0.04)';
const raised = '0px 4px 12px rgba(15, 23, 42, 0.06)';

export const shadows = {
  none: 'none',
  xs: resting,
  sm: resting,
  md: raised,
  lg: raised,
  xl: raised,
  xxl: raised,
} as const;

// Z-index utilities
export const zIndex = {
  dropdown: 1000,
  sticky: 1020,
  fixed: 1030,
  modalBackdrop: 1040,
  modal: 1050,
  popover: 1060,
  tooltip: 1070,
} as const;

// Animation utilities
const ease = 'cubic-bezier(0.2, 0, 0, 1)';

export const transitions = {
  fast: `120ms ${ease}`,
  normal: `200ms ${ease}`,
  slow: `320ms ${ease}`,
  bounce: `200ms ${ease}`,
} as const;

// Breakpoint utilities
export const breakpoints = {
  xs: 0,
  sm: 600,
  md: 900,
  lg: 1200,
  xl: 1536,
} as const;

/**
 * Get theme-aware color with opacity
 */
export const getColorWithOpacity = (theme: Theme, color: string, opacity: number) => {
  const paletteColor = theme.palette[color as keyof typeof theme.palette];
  if (paletteColor && typeof paletteColor === 'object' && 'main' in paletteColor) {
    return alpha(paletteColor.main, opacity);
  }
  return alpha(color, opacity);
};

/**
 * Get responsive spacing
 */
export const getResponsiveSpacing = (theme: Theme, spacingKey: keyof typeof spacing) => {
  return theme.spacing(spacing[spacingKey]);
};

/**
 * Get theme-aware shadow
 */
export const getShadow = (shadow: keyof typeof shadows) => {
  return shadows[shadow];
};

/**
 * Get theme-aware border radius
 */
export const getBorderRadius = (radius: keyof typeof borderRadius) => {
  return borderRadius[radius];
};

/**
 * Common component styles that can be reused
 */
export const componentStyles = {
  // Card styles
  card: (theme: Theme) => ({
    borderRadius: getBorderRadius('card'),
    boxShadow: getShadow('sm'),
    border: `1px solid ${theme.palette.divider}`,
    transition: transitions.fast,
  }),

  // Button styles
  button: (theme: Theme) => ({
    borderRadius: getBorderRadius('xl'),
    textTransform: 'none' as const,
    fontWeight: 600,
    transition: transitions.normal,
    '&:hover': {
      transform: 'translateY(-1px)',
    },
  }),

  // Input styles
  input: (theme: Theme) => ({
    borderRadius: getBorderRadius('md'),
    '& .MuiOutlinedInput-root': {
      borderRadius: getBorderRadius('md'),
      transition: transitions.normal,
      '&:hover .MuiOutlinedInput-notchedOutline': {
        borderColor: theme.palette.primary.main,
      },
      '&.Mui-focused .MuiOutlinedInput-notchedOutline': {
        borderColor: theme.palette.primary.main,
        borderWidth: 2,
      },
    },
  }),

  // Container styles
  container: (theme: Theme) => ({
    padding: getResponsiveSpacing(theme, 'lg'),
    [theme.breakpoints.down('md')]: {
      padding: getResponsiveSpacing(theme, 'md'),
    },
    [theme.breakpoints.down('sm')]: {
      padding: getResponsiveSpacing(theme, 'sm'),
    },
  }),

  // Section styles
  section: (theme: Theme) => ({
    padding: `${getResponsiveSpacing(theme, 'xxl')} 0`,
    [theme.breakpoints.down('md')]: {
      padding: `${getResponsiveSpacing(theme, 'xl')} 0`,
    },
    [theme.breakpoints.down('sm')]: {
      padding: `${getResponsiveSpacing(theme, 'lg')} 0`,
    },
  }),

  // Hero section styles
  hero: (theme: Theme) => ({
    background: `linear-gradient(135deg, ${theme.palette.primary.main} 0%, ${theme.palette.primary.dark} 100%)`,
    color: theme.palette.primary.contrastText,
    position: 'relative' as const,
    overflow: 'hidden' as const,
    '&::before': {
      content: '""',
      position: 'absolute' as const,
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      background: 'radial-gradient(circle at 20% 50%, rgba(255,255,255,0.1) 0%, transparent 50%), radial-gradient(circle at 80% 80%, rgba(255,255,255,0.08) 0%, transparent 50%)',
      pointerEvents: 'none' as const,
    },
  }),

  // Trust signal styles
  trustSignal: (theme: Theme) => ({
    display: 'flex',
    alignItems: 'center',
    gap: getResponsiveSpacing(theme, 'sm'),
    color: theme.palette.primary.contrastText,
    fontWeight: 600,
    fontSize: '0.95rem',
  }),

  // Step number styles
  stepNumber: (theme: Theme, color: string) => ({
    position: 'absolute' as const,
    top: -15,
    left: '50%',
    transform: 'translateX(-50%)',
    width: 30,
    height: 30,
    borderRadius: getBorderRadius('round'),
    backgroundColor: color,
    color: theme.palette.primary.contrastText,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontWeight: 700,
    fontSize: '0.9rem',
  }),

  // Benefit card styles
  benefitCard: (theme: Theme) => ({
    height: '100%',
    backgroundColor: theme.palette.background.paper,
    border: `2px solid ${theme.palette.primary.main}`,
    borderRadius: getBorderRadius('md'),
    transition: transitions.normal,
    '&:hover': {
      transform: 'translateY(-8px)',
      boxShadow: getShadow('xl'),
      borderColor: theme.palette.primary.dark,
    },
  }),

  // Icon container styles
  iconContainer: (theme: Theme, color: string) => ({
    width: 60,
    height: 60,
    borderRadius: getBorderRadius('round'),
    backgroundColor: color,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    margin: '0 auto',
    marginBottom: getResponsiveSpacing(theme, 'sm'),
  }),
};

/**
 * Typography utilities
 */
export const typography = {
  // Responsive font sizes
  responsive: {
    h1: {
      fontSize: { xs: '2.25rem', sm: '3rem', md: '3.5rem' },
      fontWeight: 800,
      letterSpacing: '-0.02em',
      lineHeight: 1.1,
    },
    h2: {
      fontSize: { xs: '1.75rem', md: '2.5rem' },
      fontWeight: 700,
      letterSpacing: '-0.02em',
      lineHeight: 1.2,
    },
    h3: {
      fontSize: { xs: '1.5rem', md: '2rem' },
      fontWeight: 700,
      letterSpacing: '-0.015em',
      lineHeight: 1.25,
    },
    body: {
      fontSize: { xs: '1rem', md: '1.1rem' },
      lineHeight: 1.6,
    },
    caption: {
      fontSize: { xs: '0.875rem', md: '0.95rem' },
      fontWeight: 600,
    },
    // Marketing-only display scale — used on homepage hero/section headlines only
    display: {
      fontSize: { xs: '2.5rem', sm: '3.5rem', md: '4.5rem' },
      fontWeight: 800,
      letterSpacing: '-0.03em',
      lineHeight: 1.05,
    },
    displaySm: {
      fontSize: { xs: '2rem', sm: '2.75rem', md: '3.5rem' },
      fontWeight: 700,
      letterSpacing: '-0.025em',
      lineHeight: 1.1,
    },
  },
} as const;

/**
 * Marketing-only gradient tokens — used exclusively on homepage/marketing surfaces.
 * Product dashboards and catalog pages keep the neutral palette.
 */
export const marketingGradients = {
  // Hero background gradient
  hero: `linear-gradient(135deg, ${brandTokens.primary.dark} 0%, ${brandTokens.primary.main} 45%, ${brandTokens.primary.light} 100%)`,
  // Accent overlay used atop hero for depth: blue chrome warmed by delivery teal
  heroOverlay: `radial-gradient(ellipse at 20% 50%, ${alpha(
    brandTokens.primary.light,
    0.28
  )} 0%, transparent 55%), radial-gradient(ellipse at 80% 20%, ${alpha(
    brandTokens.secondary.light,
    0.18
  )} 0%, transparent 50%)`,
  // Subtle tinted section backgrounds
  sectionBlue: `linear-gradient(180deg, ${alpha(
    brandTokens.primary.main,
    0.05
  )} 0%, ${alpha(brandTokens.primary.main, 0)} 100%)`,
  sectionTeal: `linear-gradient(180deg, ${alpha(
    brandTokens.secondary.main,
    0.05
  )} 0%, ${alpha(brandTokens.secondary.main, 0)} 100%)`,
  // Card accent (for bento tiles)
  cardAccent: `linear-gradient(135deg, ${alpha(
    brandTokens.primary.main,
    0.06
  )} 0%, ${alpha(brandTokens.primary.light, 0.02)} 100%)`,
  // Purchase CTA pill/button gradient — Buy / Pay / Checkout only
  ctaPill: `linear-gradient(135deg, ${brandTokens.cta.light} 0%, ${brandTokens.cta.main} 100%)`,
  // Download section dark background
  download: `linear-gradient(135deg, ${brandTokens.text.primary} 0%, #1E293B 50%, ${brandTokens.text.primary} 100%)`,
} as const;

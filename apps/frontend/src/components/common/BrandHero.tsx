import { Box, type SxProps, type Theme } from '@mui/material';
import React from 'react';

export interface BrandHeroProps {
  children: React.ReactNode;
  sx?: SxProps<Theme>;
  'data-testid'?: string;
}

const LINES = [
  { length: 1, opacity: 1 },
  { length: 0.7, opacity: 0.6 },
  { length: 0.45, opacity: 0.35 },
];

/** Faint speed lines behind the hero content. Decorative only. */
function Slipstream({ width, sx }: { width: number; sx?: SxProps<Theme> }) {
  return (
    <Box
      aria-hidden
      sx={[
        {
          position: 'absolute',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'flex-end',
          gap: '6px',
          width,
          transform: 'rotate(-8deg)',
          pointerEvents: 'none',
        },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    >
      {LINES.map((l) => (
        <Box
          key={l.length}
          sx={{ width: width * l.length, height: 4, borderRadius: 4, bgcolor: 'common.white', opacity: l.opacity }}
        />
      ))}
    </Box>
  );
}

/**
 * Sillage hero: the brand-blue band at the top of the business Home and Orders.
 * Bottom corners lean forward (small left, large right) and a faint slipstream runs behind.
 * Children are on blue: use white text and `onDark` controls.
 */
export const BrandHero: React.FC<BrandHeroProps> = ({ children, sx, 'data-testid': testId }) => (
  <Box
    data-testid={testId}
    sx={[
      {
        position: 'relative',
        overflow: 'hidden',
        bgcolor: 'primary.main',
        color: 'primary.contrastText',
        borderRadius: '8px 8px 28px 8px',
        px: { xs: 2, md: 3 },
        py: { xs: 2, md: 2.5 },
        mb: 2,
      },
      ...(Array.isArray(sx) ? sx : [sx]),
    ]}
  >
    <Box aria-hidden sx={{ position: 'absolute', inset: 0, opacity: 0.16, pointerEvents: 'none' }}>
      <Slipstream width={260} sx={{ right: -40, top: 12 }} />
      <Slipstream width={150} sx={{ right: 80, bottom: 10 }} />
    </Box>
    <Box sx={{ position: 'relative', zIndex: 1 }}>{children}</Box>
  </Box>
);

/** Outlined button look for use on the blue hero. */
export const onDarkOutlinedSx = {
  color: 'common.white',
  borderColor: 'rgba(255,255,255,0.7)',
  '&:hover': { borderColor: 'common.white', bgcolor: 'rgba(255,255,255,0.12)' },
} as const;

/** Solid white button with blue text for the main action on the blue hero. */
export const onDarkContainedSx = {
  bgcolor: 'common.white',
  color: 'primary.main',
  '&:hover': { bgcolor: 'rgba(255,255,255,0.9)' },
} as const;

export default BrandHero;

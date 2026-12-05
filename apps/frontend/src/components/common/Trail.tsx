import { Box, type SxProps, type Theme } from '@mui/material';
import React from 'react';

/** Longest line first: the speed lines the logo cat leaves behind. */
const LINES = [
  { length: 1, opacity: 1 },
  { length: 0.7, opacity: 0.6 },
  { length: 0.45, opacity: 0.35 },
] as const;

export interface TrailProps {
  /** Width in px of the longest line. Ignored with `stretch`. */
  width?: number;
  /** Fill the parent's width. */
  stretch?: boolean;
  color?: string;
  sx?: SxProps<Theme>;
}

/** The Rendasua trail. Decorative only, hidden from screen readers. Never on card edges. */
export const Trail: React.FC<TrailProps> = ({ width = 22, stretch = false, color = 'primary.main', sx }) => {
  const thickness = stretch || width >= 20 ? 2 : 1.5;
  return (
    <Box
      aria-hidden
      sx={[
        {
          width: stretch ? '100%' : width,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'flex-end',
          gap: `${thickness * 1.5}px`,
          flexShrink: 0,
        },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    >
      {LINES.map((l, i) => (
        <Box
          key={i}
          sx={{
            width: `${l.length * 100}%`,
            height: thickness,
            borderRadius: thickness,
            bgcolor: color,
            opacity: l.opacity,
          }}
        />
      ))}
    </Box>
  );
};

export default Trail;

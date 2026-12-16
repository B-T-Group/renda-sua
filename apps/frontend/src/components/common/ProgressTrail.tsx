import { Box, type SxProps, type Theme } from '@mui/material';
import React from 'react';
import { progressSegments } from '../../utils/progressTrail';
import { Trail } from './Trail';

export interface ProgressTrailProps {
  steps: number;
  /** Zero-based index of the current step. Steps before it are done. */
  current: number;
  complete?: boolean;
  /** Screen-reader label, e.g. "Step 2 of 3". */
  label?: string;
  sx?: SxProps<Theme>;
}

/**
 * Progress as slanted segments with the speed-line trail behind it.
 * Done is blue, the current step is gold ("now"), the rest is a quiet line.
 */
export const ProgressTrail: React.FC<ProgressTrailProps> = ({ steps, current, complete = false, label, sx }) => {
  const segments = progressSegments(steps, current, complete);
  const now = Math.min(Math.max(current, 0), Math.max(steps - 1, 0));
  return (
    <Box
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={steps}
      aria-valuenow={complete ? steps : now + 1}
      sx={[{ display: 'flex', alignItems: 'center', gap: 1 }, ...(Array.isArray(sx) ? sx : [sx])]}
    >
      <Trail width={14} />
      <Box sx={{ flex: 1, display: 'flex', gap: '4px', px: '2px' }}>
        {segments.map((state, i) => (
          <Box
            key={i}
            data-testid={`progress-trail-${state}`}
            sx={{
              flex: 1,
              height: 6,
              borderRadius: '1.5px',
              transform: 'skewX(-20deg)',
              bgcolor: state === 'done' ? 'primary.main' : state === 'now' ? 'accent.main' : 'divider',
            }}
          />
        ))}
      </Box>
    </Box>
  );
};

export default ProgressTrail;

import { Check } from '@mui/icons-material';
import { Box, type StepIconProps } from '@mui/material';
import { useStepContext } from '@mui/material/Step';
import { useStepperContext } from '@mui/material/Stepper';
import React from 'react';
import { Trail } from './Trail';

const ICON = 28;

/**
 * Step circle in the Sillage style: done is blue with a check, the current step is gold
 * ("now") with dark ink, upcoming steps are outlined.
 */
export const TrailStepIcon: React.FC<StepIconProps> = ({ active, completed, icon }) => (
  <Box
    data-testid={completed ? 'trail-step-done' : active ? 'trail-step-now' : 'trail-step-next'}
    sx={{
      width: ICON,
      height: ICON,
      borderRadius: '50%',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      fontSize: '0.8125rem',
      fontWeight: 700,
      border: '2px solid',
      borderColor: completed ? 'primary.main' : active ? 'accent.main' : 'divider',
      bgcolor: completed ? 'primary.main' : active ? 'accent.main' : 'transparent',
      color: completed ? 'primary.contrastText' : active ? 'accent.contrastText' : 'text.secondary',
    }}
  >
    {completed ? <Check sx={{ fontSize: 16 }} /> : icon}
  </Box>
);

/**
 * Connector for alternative-label steppers: a blue line between done steps and the
 * speed-line trail leading into the current step.
 */
export const TrailStepConnector: React.FC = () => {
  const { active, completed } = useStepContext() as { active?: boolean; completed?: boolean };
  const { alternativeLabel } = useStepperContext() as { alternativeLabel?: boolean };
  const position = alternativeLabel
    ? { position: 'absolute' as const, top: ICON / 2 - 1, left: `calc(-50% + ${ICON / 2 + 6}px)`, right: `calc(50% + ${ICON / 2 + 6}px)` }
    : { flex: 1, mx: 1 };
  if (active && !completed) {
    return (
      <Box data-testid="trail-step-connector-now" sx={{ ...position, top: alternativeLabel ? ICON / 2 - 6 : undefined }}>
        <Trail stretch />
      </Box>
    );
  }
  return (
    <Box
      sx={{
        ...position,
        height: 2,
        borderRadius: 1,
        bgcolor: completed ? 'primary.main' : 'divider',
      }}
    />
  );
};

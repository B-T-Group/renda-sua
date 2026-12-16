import { DeliveryDining } from '@mui/icons-material';
import { Avatar, Stack, Typography } from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';
import type { OrderRatingAgentProfile } from '../../hooks/useOrderRatingEligibility';

export interface RatingAgentHeaderProps {
  agent: OrderRatingAgentProfile | null | undefined;
}

const AVATAR_SIZE = 96;

export const getAgentInitials = (
  agent: OrderRatingAgentProfile | null | undefined
): string =>
  [agent?.firstName, agent?.lastName]
    .map((part) => part?.trim().charAt(0).toUpperCase() ?? '')
    .join('');

/**
 * Delivery agent identity (photo or initials/icon fallback + name) shown above
 * the agent rating form so the client knows exactly who they are rating.
 */
const RatingAgentHeader: React.FC<RatingAgentHeaderProps> = ({ agent }) => {
  const { t } = useTranslation();
  const fullName = [agent?.firstName, agent?.lastName]
    .filter(Boolean)
    .join(' ')
    .trim();
  const initials = getAgentInitials(agent);
  const displayName =
    fullName || t('rating.dialog.agentFallbackName', 'Your delivery agent');

  return (
    <Stack alignItems="center" spacing={1.5} sx={{ textAlign: 'center' }}>
      <Avatar
        src={agent?.profilePictureUrl || undefined}
        alt={displayName}
        sx={{
          width: AVATAR_SIZE,
          height: AVATAR_SIZE,
          fontSize: 36,
          bgcolor: 'primary.main',
        }}
      >
        {initials || <DeliveryDining sx={{ fontSize: 48 }} />}
      </Avatar>
      <Typography variant="h5" fontWeight={700}>
        {displayName}
      </Typography>
      {fullName && (
        <Typography variant="body2" color="text.secondary">
          {t('rating.dialog.agentSubtitle', 'Your delivery agent')}
        </Typography>
      )}
    </Stack>
  );
};

export default RatingAgentHeader;

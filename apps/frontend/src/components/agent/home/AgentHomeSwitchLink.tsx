import { SwapHoriz } from '@mui/icons-material';
import { Box, Button } from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';
import type { AgentHomeMode } from '../../../utils/agentHomeMode';

export const AgentHomeSwitchLink: React.FC<{
  mode: AgentHomeMode;
  onClick: () => void;
}> = ({ mode, onClick }) => {
  const { t } = useTranslation();
  const label =
    mode === 'deliveries'
      ? t('agent.earnHome.home.switchToCommercial')
      : mode === 'prospecting'
      ? t('agent.earnHome.home.switchToDelivery')
      : t('agent.earnHome.home.switchChange');
  return (
    <Box sx={{ display: 'flex', justifyContent: 'center', py: 2 }}>
      <Button
        startIcon={<SwapHoriz />}
        onClick={onClick}
        data-testid="home-switch-link"
        sx={{ fontWeight: 600 }}
      >
        {label}
      </Button>
    </Box>
  );
};

export default AgentHomeSwitchLink;

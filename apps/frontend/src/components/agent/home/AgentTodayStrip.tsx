import { ChevronRight } from '@mui/icons-material';
import { Box, Card, CardActionArea, Skeleton, Typography } from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { earnMoney } from '../../../utils/agentHomeMode';
import { swiftRadius } from '../../../theme/themeUtils';

interface Props {
  earned: number | null;
  deliveries: number | null;
  active: number | null;
  currency: string;
  loading?: boolean;
  onClick: () => void;
}

/** Compact "Today" strip that replaces the earnings widget and quick stats. */
export const AgentTodayStrip: React.FC<Props> = ({
  earned,
  deliveries,
  active,
  currency,
  loading,
  onClick,
}) => {
  const { t, i18n } = useTranslation();
  const cell = (label: string, value: React.ReactNode, strong?: boolean) => (
    <Box sx={{ flex: strong ? 1.6 : 1, minWidth: 0 }}>
      <Typography
        variant="caption"
        color="text.secondary"
        noWrap
        display="block"
      >
        {label}
      </Typography>
      {loading ? (
        <Skeleton width={60} />
      ) : (
        <Typography
          variant={strong ? 'h6' : 'subtitle1'}
          fontWeight={700}
          color={strong ? 'success.main' : 'text.primary'}
          noWrap
        >
          {value}
        </Typography>
      )}
    </Box>
  );
  return (
    <Card
      variant="outlined"
      sx={{ borderRadius: swiftRadius.card }}
      data-testid="home-today-strip"
    >
      <CardActionArea
        onClick={onClick}
        sx={{ display: 'flex', alignItems: 'center', gap: 1.5, px: 2, py: 1.5 }}
      >
        {cell(
          t('agent.earnHome.home.todayEarned'),
          earnMoney(earned ?? 0, currency, i18n.language),
          true
        )}
        {cell(t('agent.earnHome.home.deliveries'), deliveries ?? 0)}
        {cell(t('agent.earnHome.home.active'), active ?? 0)}
        <ChevronRight color="action" />
      </CardActionArea>
    </Card>
  );
};

export default AgentTodayStrip;

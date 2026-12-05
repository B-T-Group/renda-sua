import { ChevronRight } from '@mui/icons-material';
import {
  Badge,
  Box,
  Button,
  Card,
  CardActionArea,
  CardActions,
  CardContent,
  Skeleton,
  Typography,
} from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { getOrderStatusBoxColor } from '../orders/shared';
import { swiftRadius } from '../../theme/themeUtils';

/** Admin hub side-nav category */
export type AdminModuleSection =
  | 'people'
  | 'operations'
  | 'moderation'
  | 'catalog'
  | 'finance'
  | 'platform';

export interface BusinessDashboardModule {
  title: string;
  description: string;
  icon: React.ReactNode;
  count: number | null;
  color: string;
  path: string;
  orderCountByStatus?: Record<string, number>;
  /** Platform permission required to show this admin module */
  requiredPermission?: string;
  /** Shown when the user holds any of these permissions */
  requiredAnyPermission?: string[];
  /** Visible only to superusers, even when they pass every permission check */
  superuserOnly?: boolean;
  /** Admin tools category for side-nav grouping */
  section?: AdminModuleSection;
  showBadge?: boolean;
  countBreakdown?: {
    verified: number;
    other: number;
    otherLabel: string;
  };
}

export interface BusinessDashboardModuleCardProps {
  module: BusinessDashboardModule;
  isLoading: boolean;
  /** Compact full-width row used on Home (left accent, icon, title, badge, Manage ›). */
  fullWidth?: boolean;
}

const BusinessDashboardModuleCard: React.FC<BusinessDashboardModuleCardProps> = ({
  module: card,
  isLoading,
  fullWidth,
}) => {
  const { t } = useTranslation();
  const navigate = useNavigate();

  if (fullWidth) {
    return (
      <Card
        elevation={0}
        data-testid="module-card-compact"
        sx={{
          width: '100%',
          border: 1,
          borderColor: 'divider',
          borderLeft: 4,
          borderLeftColor: card.color,
          borderRadius: swiftRadius.card,
          mb: 1.5,
        }}
      >
        <CardActionArea
          disabled={isLoading}
          onClick={() => navigate(card.path)}
          sx={{ p: 2, display: 'block' }}
        >
          <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1.5 }}>
            <Box aria-hidden sx={{ color: card.color, display: 'flex', '& svg': { fontSize: 36 } }}>
              {card.icon}
            </Box>
            <Box sx={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
              <Typography variant="subtitle1" component="h2" fontWeight={700}>
                {card.title}
              </Typography>
              {card.showBadge && card.count != null && card.count > 0 ? (
                <Badge badgeContent={card.count} color="error" sx={{ ml: 1.5 }} />
              ) : null}
            </Box>
          </Box>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
            {card.description}
          </Typography>
          <Box
            sx={{
              display: 'flex',
              justifyContent: 'flex-end',
              alignItems: 'center',
              mt: 0.5,
              color: 'primary.main',
              fontWeight: 600,
            }}
          >
            <Typography variant="button" component="span" sx={{ textTransform: 'none' }}>
              {t('common.manage')}
            </Typography>
            <ChevronRight fontSize="small" />
          </Box>
        </CardActionArea>
      </Card>
    );
  }

  return (
    <Card
      elevation={0}
      sx={{
        width: {
          xs: '100%',
          sm: 'calc(50% - 12px)',
          md: 'calc(33.333% - 16px)',
        },
        display: 'flex',
        flexDirection: 'column',
        border: 1,
        borderColor: 'divider',
        borderRadius: swiftRadius.card,
        transition: 'transform 0.2s ease-in-out, box-shadow 0.2s ease-in-out',
        '&:hover': {
          transform: 'translateY(-4px)',
          boxShadow: 3,
          borderColor: 'action.hover',
        },
      }}
    >
      <CardContent sx={{ flexGrow: 1, textAlign: 'center' }}>
        <Box
          sx={{
            display: 'flex',
            justifyContent: 'center',
            mb: 2,
            color: card.color,
          }}
        >
          {card.icon}
        </Box>
        <Typography variant="h6" component="h2" gutterBottom>
          {card.title}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          {card.description}
        </Typography>
        {card.count !== null && (
          <Badge
            badgeContent={card.showBadge ? card.count : 0}
            color="error"
            invisible={!card.showBadge}
          >
            <Typography
              variant="h4"
              component="div"
              color="primary"
              sx={{ mb: 1 }}
            >
              {isLoading ? (
                <Skeleton
                  variant="text"
                  width={60}
                  height={40}
                  sx={{ mx: 'auto' }}
                />
              ) : (
                card.count
              )}
            </Typography>
          </Badge>
        )}
        {card.countBreakdown && (
          <Typography
            variant="body2"
            color="text.secondary"
            sx={{ mb: 1 }}
            component="div"
          >
            {t('business.dashboard.verified', 'Verified')}:{' '}
            {card.countBreakdown.verified} · {card.countBreakdown.otherLabel}:{' '}
            {card.countBreakdown.other}
          </Typography>
        )}
        {card.orderCountByStatus &&
          Object.keys(card.orderCountByStatus).length > 0 && (
            <Box
              sx={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: 0.75,
                mt: 1,
                justifyContent: 'center',
              }}
            >
              {Object.entries(card.orderCountByStatus)
                .sort(([a], [b]) => a.localeCompare(b))
                .map(([status, n]) => (
                  <Box
                    key={status}
                    sx={{
                      bgcolor: getOrderStatusBoxColor(status),
                      color: 'text.primary',
                      px: 1,
                      py: 0.5,
                      borderRadius: 1,
                      fontSize: '0.75rem',
                      fontWeight: 500,
                    }}
                  >
                    {t(`common.orderStatus.${status}`, status)}: {n}
                  </Box>
                ))}
            </Box>
          )}
      </CardContent>
      <CardActions sx={{ justifyContent: 'center', pb: 2 }}>
        <Button
          variant="contained"
          onClick={() => navigate(card.path)}
          disabled={isLoading}
          sx={{
            backgroundColor: card.color,
            '&:hover': {
              backgroundColor: card.color,
              opacity: 0.9,
            },
          }}
        >
          {t('common.manage')}
        </Button>
      </CardActions>
    </Card>
  );
};

export default BusinessDashboardModuleCard;

import { Assignment, Dashboard } from '@mui/icons-material';
import { Badge, Box, Paper, useTheme, useMediaQuery } from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAgentEarningsSummary } from '../../hooks/useAgentEarningsSummary';
import { useAgentFocus } from '../../hooks/useAgentFocus';
import { showsActiveOrdersNav } from '../../utils/agentHomeMode';
import { useUserProfileContext } from '../../contexts/UserProfileContext';
import { agentAppLocked, useAgentContractContext } from '../../contexts/AgentContractContext';
import { useAgentEarnFlowCovering } from '../../utils/agentEarnFlowChrome';

const AgentBottomNav: React.FC = () => {
  const { t } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const { userType } = useUserProfileContext();
  const contract = useAgentContractContext();
  const { focus } = useAgentFocus();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));
  const { summary } = useAgentEarningsSummary(userType === 'agent' && isMobile);

  const activeOrderCount = summary?.activeOrderCount ?? 0;
  // Prospecting-only agents lose Orders unless they still hold an order.
  const showActiveTab = showsActiveOrdersNav(focus, activeOrderCount);

  const earnFlowCovering = useAgentEarnFlowCovering();

  // Only show for agents on mobile
  if (userType !== 'agent' || !isMobile || earnFlowCovering) {
    return null;
  }
  if (agentAppLocked(userType, contract.status, contract.loading, contract.lockReleased)) {
    return null;
  }

  const isHomeActive = location.pathname === '/open-orders';
  // Orders (active, available, history) is active for /orders or /orders/:orderId (not /orders/batch, /orders/confirmation, etc.)
  const isActiveOrdersActive =
    location.pathname === '/orders' ||
    (location.pathname.startsWith('/orders/') &&
      !location.pathname.startsWith('/orders/batch') &&
      !location.pathname.startsWith('/orders/confirmation'));

  const handleNavigate = (path: string) => {
    navigate(path);
  };

  return (
    <Paper
      elevation={3}
      data-app-chrome="bottom-nav"
      sx={{
        position: 'fixed',
        bottom: 0,
        left: 0,
        right: 0,
        zIndex: 1000,
        borderRadius: 0,
        borderTop: '1px solid',
        borderColor: 'divider',
        backgroundColor: 'background.paper',
        // Safe area padding for devices with notches
        paddingBottom: 'env(safe-area-inset-bottom, 0)',
        display: { xs: 'block', md: 'none' },
      }}
    >
      <Box
        sx={{
          display: 'flex',
          height: 64,
          alignItems: 'center',
          justifyContent: 'space-around',
        }}
      >
        <Box
          onClick={() => handleNavigate('/open-orders')}
          sx={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 0.5,
            cursor: 'pointer',
            minHeight: 48,
            color: isHomeActive ? 'primary.main' : 'text.secondary',
            backgroundColor: 'transparent',
            transition: 'all 0.2s ease-in-out',
            '&:hover': {
              backgroundColor: 'action.hover',
            },
            '&:active': {
              backgroundColor: 'action.hover',
            },
          }}
        >
          <Dashboard
            sx={{
              fontSize: 24,
              color: isHomeActive ? 'primary.main' : 'text.secondary',
            }}
          />
          <Box
            component="span"
            sx={{
              fontSize: '0.75rem',
              fontWeight: isHomeActive ? 600 : 400,
              textAlign: 'center',
              lineHeight: 1.2,
            }}
          >
            {t('common.dashboard', 'Dashboard')}
          </Box>
        </Box>

        {/* Orders tab (active + available + history), badge = active count */}
        {showActiveTab ? (
        <Box
          data-testid="agent-nav-orders"
          onClick={() => handleNavigate('/orders')}
          sx={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 0.5,
            cursor: 'pointer',
            minHeight: 48,
            color: isActiveOrdersActive
              ? 'primary.main'
              : 'text.secondary',
            backgroundColor: 'transparent',
            transition: 'all 0.2s ease-in-out',
            '&:hover': {
              backgroundColor: 'action.hover',
            },
            '&:active': {
              backgroundColor: 'action.hover',
            },
          }}
        >
          <Badge
            badgeContent={activeOrderCount}
            color="primary"
            max={99}
            invisible={activeOrderCount === 0}
          >
            <Assignment
              sx={{
                fontSize: 24,
                color: isActiveOrdersActive
                  ? 'primary.main'
                  : 'text.secondary',
              }}
            />
          </Badge>
          <Box
            component="span"
            sx={{
              fontSize: '0.75rem',
              fontWeight: isActiveOrdersActive ? 600 : 400,
              textAlign: 'center',
              lineHeight: 1.2,
            }}
          >
            {t('agent.ordersHub.title', 'Orders')}
          </Box>
        </Box>
        ) : null}
      </Box>
    </Paper>
  );
};

export default AgentBottomNav;

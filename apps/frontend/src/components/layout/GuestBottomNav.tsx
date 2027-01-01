import { getSiteHostRole } from '../../utils/siteHosts';
import { useMediaQuery, useTheme } from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';
import { useSessionAuth } from '../../contexts/SessionAuthContext';
import {
  BROWSE_LANES,
  isBrowseLanePathActive,
} from '../../utils/browseMarketLanes';
import BottomNavBar, { BottomNavTab } from './BottomNavBar';

const GuestBottomNav: React.FC = () => {
  const { t } = useTranslation();
  const location = useLocation();
  const { isAuthenticated: hasSession } = useSessionAuth();
  // Marketing host never reads the session: always the guest view.
  const isAuthenticated = getSiteHostRole() !== 'marketing' && hasSession;
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));

  // /signup already has a log-in link; the bar covers the last chooser cards on short phones.
  if (isAuthenticated || !isMobile || location.pathname === '/signup') {
    return null;
  }

  const tabs: BottomNavTab[] = BROWSE_LANES.map((lane) => ({
    key: lane.key,
    label: t(lane.labelKey, lane.labelDefault),
    path: lane.path,
    icon: lane.icon,
    active: isBrowseLanePathActive(location.pathname, lane.path),
  }));

  return <BottomNavBar tabs={tabs} />;
};

export default GuestBottomNav;

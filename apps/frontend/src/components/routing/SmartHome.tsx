import React, { lazy, Suspense } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useSessionAuth } from '../../contexts/SessionAuthContext';
import { useUserProfileContext } from '../../contexts/UserProfileContext';
import LoadingPage from '../common/LoadingPage';
import {
  getPersonaHomePath,
  isAppHomeEntry,
  stripAppEntry,
} from '../../utils/marketingRoutes';

const HomePage = lazy(() => import('../pages/HomePage'));

/**
 * Root path: everyone sees the marketing homepage.
 * The explicit app entry (after sign-in, or when launching the installed app)
 * sends signed-in users to their persona's home.
 */
const SmartHome: React.FC = () => {
  const location = useLocation();
  const { isAuthenticated, isSessionReady } = useSessionAuth();
  const profileState = useUserProfileContext();
  const openApp = isAppHomeEntry(location.pathname, location.search);

  if (!isSessionReady || (openApp && isAuthenticated && profileState.loading)) {
    return (
      <LoadingPage message="Loading" subtitle="Please wait" showProgress />
    );
  }

  if (openApp && isAuthenticated) {
    return (
      <Navigate
        to={getPersonaHomePath(profileState, stripAppEntry(location.search))}
        replace
      />
    );
  }

  return (
    <Suspense
      fallback={
        <LoadingPage message="Loading" subtitle="Please wait" showProgress />
      }
    >
      <HomePage />
    </Suspense>
  );
};

export default SmartHome;

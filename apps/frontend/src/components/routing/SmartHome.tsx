import React, { lazy, Suspense } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useSessionAuth } from '../../contexts/SessionAuthContext';
import { useUserProfileContext } from '../../contexts/UserProfileContext';
import LoadingPage from '../common/LoadingPage';
import { getPersonaHomePath, stripAppEntry } from '../../utils/marketingRoutes';
import { getSiteHostRole } from '../../utils/siteHosts';

const HomePage = lazy(() => import('../pages/HomePage'));

const homeFallback = (
  <LoadingPage message="Loading" subtitle="Please wait" showProgress />
);

/**
 * Root path `/`.
 * - Marketing host: always the marketing homepage; the session is not read.
 * - App host: the app entry. Signed-in users go to their persona home;
 *   visitors go to the marketplace (/items).
 * - Localhost and unknown hosts (one host serves everything): the marketing
 *   homepage for visitors, the persona home for signed-in users.
 */
const SmartHome: React.FC = () => {
  const location = useLocation();
  const role = getSiteHostRole();
  const { isAuthenticated, isSessionReady } = useSessionAuth();
  const profileState = useUserProfileContext();

  if (role === 'marketing') {
    return (
      <Suspense fallback={homeFallback}>
        <HomePage />
      </Suspense>
    );
  }

  if (!isSessionReady || (isAuthenticated && profileState.loading)) {
    return homeFallback;
  }

  if (isAuthenticated) {
    return (
      <Navigate
        to={getPersonaHomePath(profileState, stripAppEntry(location.search))}
        replace
      />
    );
  }

  if (role === 'app') {
    return (
      <Navigate
        to={{ pathname: '/items', search: stripAppEntry(location.search) }}
        replace
      />
    );
  }

  return (
    <Suspense fallback={homeFallback}>
      <HomePage />
    </Suspense>
  );
};

export default SmartHome;

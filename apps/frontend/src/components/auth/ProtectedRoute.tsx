import { Lock } from '@mui/icons-material';
import { Box, Button, Typography } from '@mui/material';
import SignedOutPrompt, { marketplaceHref } from './SignedOutPrompt';
import { currentRouteReturnTo } from '../../utils/logoutNavigation';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth0 } from '@auth0/auth0-react';
import { useLocation } from 'react-router-dom';
import { useSessionAuth } from '../../contexts/SessionAuthContext';
import { isAdminPath } from '../../utils/adminPaths';
import { authorizationParamsWithActivePersona } from '../../utils/activePersonaStorage';
import LoadingPage from '../common/LoadingPage';
import EmailVerificationPage from '../pages/EmailVerificationPage';

interface ProtectedRouteProps {
  children: React.ReactNode;
}

const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ children }) => {
  const { isAuthenticated, isSessionReady, isLoading, user, isLoggingOut } =
    useSessionAuth();
  const { t } = useTranslation();
  const { loginWithRedirect } = useAuth0();
  const location = useLocation();

  if (isLoggingOut) {
    return <LoadingPage message={t('auth.signingOut', 'Signing out…')} />;
  }

  if (isLoading || !isSessionReady) {
    return (
      <LoadingPage
        message={t('auth.checkingSession', 'Checking your session…')}
      />
    );
  }

  if (!isAuthenticated) {
    // #338 decision 4: admins stay on Auth0 Universal Login (not the in-app code gate).
    const isAdminRoute = isAdminPath(location.pathname);

    if (isAdminRoute) {
      return (
        <Box
          display="flex"
          flexDirection="column"
          justifyContent="center"
          alignItems="center"
          minHeight="50vh"
          gap={2}
        >
          <Lock color="action" sx={{ fontSize: 64 }} />
          <Typography variant="h5" component="h2" gutterBottom>
            {t('auth.adminSignIn.title', 'Sign in required')}
          </Typography>
          <Typography variant="body1" color="text.secondary" textAlign="center">
            {t(
              'auth.adminSignIn.description',
              'You need to sign in to access this admin page.'
            )}
          </Typography>
          <Button
            variant="contained"
            size="large"
            onClick={() =>
              void loginWithRedirect({
                authorizationParams: authorizationParamsWithActivePersona(),
                appState: {
                  returnTo: currentRouteReturnTo(location),
                },
              })
            }
          >
            {t('auth.adminSignIn.cta', 'Sign in')}
          </Button>
          <Button variant="outlined" size="large" href={marketplaceHref()}>
            {t('auth.noPermission.goHome', 'Go to home page')}
          </Button>
        </Box>
      );
    }

    return (
      <SignedOutPrompt
        key={location.pathname + location.search + location.hash}
      />
    );
  }

  // Only block when the user has an email and it is explicitly unverified.
  if (user?.email && user.email_verified === false) {
    console.log(
      'User email is not verified, redirecting to email verification page',
      user
    );
    return <EmailVerificationPage />;
  }

  return children;
};

export default ProtectedRoute;

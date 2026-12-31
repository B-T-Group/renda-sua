import { Box, Button, Stack, Typography } from '@mui/material';
import React, { lazy, Suspense, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import { useSessionAuth } from '../../contexts/SessionAuthContext';
import { useOptionalAuthGate } from '../../contexts/AuthGateContext';
import { useUserProfileContext } from '../../contexts/UserProfileContext';
import {
  useWebSocialSignIn,
  webSocialSignIn,
} from '../../utils/webSocialSignIn';
import LoadingPage from '../common/LoadingPage';

const LoginMethodDialog = lazy(() => import('./LoginMethodDialog'));

export default function WebSocialSignInOverlay() {
  const state = useWebSocialSignIn();
  const { i18n } = useTranslation();
  const fr = i18n?.language?.toLowerCase().startsWith('fr');
  const location = useLocation();
  const navigate = useNavigate();
  const { isAuthenticated, isLoading } = useSessionAuth();
  const gateOn = useOptionalAuthGate()?.flagOn === true;

  useEffect(() => {
    if (!state.error || state.showedError || isLoading) return;
    webSocialSignIn.markErrorShown();
    if (isAuthenticated) {
      webSocialSignIn.clearError();
      return;
    }
    const target =
      location.pathname === '/auth/social-result'
        ? '/items'
        : location.pathname;
    navigate(target, { replace: true });
  }, [
    state.error,
    state.showedError,
    isLoading,
    isAuthenticated,
    location.pathname,
    navigate,
  ]);

  useEffect(() => {
    if (isAuthenticated) webSocialSignIn.clearError();
  }, [isAuthenticated]);

  if (state.active) return <SigningIn key={state.flowId} fr={!!fr} />;
  if (state.error && state.showedError && !isAuthenticated) {
    return (
      <Suspense fallback={null}>
        <LoginMethodDialog
          open
          onClose={() => {
            // The gated version closes this wrapper and shows AuthGate instead.
            if (!gateOn) webSocialSignIn.clearError();
          }}
        />
      </Suspense>
    );
  }
  return null;
}

function SigningIn({ fr }: { fr: boolean }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { isAuthenticated, isLoading, logout } = useSessionAuth();
  const profile = useUserProfileContext();
  const [timedOut, setTimedOut] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setTimedOut(true), 15000);
    return () => window.clearTimeout(timer);
  }, []);

  const onResult =
    location.pathname.replace(/[/]+$/, '') === '/auth/social-result';

  useEffect(() => {
    if (isLoading) return;
    if (onResult) return;
    if (!isAuthenticated) {
      webSocialSignIn.fail();
      return;
    }
    if (!profile.loading && location.pathname !== '/app') {
      // Give the destination route a frame to render before revealing it.
      const timer = window.setTimeout(() => webSocialSignIn.end(), 0);
      return () => window.clearTimeout(timer);
    }
    if (!profile.loading && location.pathname === '/app') {
      // /app redirects to the user's destination. Reveal profile errors there too.
      if (profile.error) webSocialSignIn.end();
    }
  }, [
    isLoading,
    isAuthenticated,
    onResult,
    profile.loading,
    profile.error,
    location.pathname,
  ]);

  if (timedOut) {
    return (
      <Box
        role="alert"
        sx={{
          position: 'fixed',
          inset: 0,
          zIndex: 10000,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          bgcolor: 'background.default',
          p: 3,
          textAlign: 'center',
        }}
      >
        <Stack spacing={2} alignItems="center">
          <Typography variant="h6">
            {fr
              ? 'Impossible de charger votre compte'
              : 'Couldn’t load your account'}
          </Typography>
          <Typography color="text.secondary">
            {fr
              ? 'Le chargement de votre compte prend plus de temps que prévu. Réessayez ou déconnectez-vous.'
              : 'Loading your account is taking longer than expected. Try again or sign out.'}
          </Typography>
          <Button variant="contained" onClick={() => window.location.reload()}>
            {fr ? 'Réessayer' : 'Retry'}
          </Button>
          <Button
            onClick={() => {
              webSocialSignIn.end();
              void logout({ reason: 'expired' }).finally(() => {
                webSocialSignIn.fail();
                navigate('/items', { replace: true });
              });
            }}
          >
            {fr ? 'Se déconnecter' : 'Sign out'}
          </Button>
        </Stack>
      </Box>
    );
  }

  return (
    <LoadingPage
      opaque
      message={fr ? 'Connexion en cours…' : 'Signing you in…'}
      subtitle={fr ? 'Veuillez patienter' : 'Please wait'}
      showProgress
    />
  );
}

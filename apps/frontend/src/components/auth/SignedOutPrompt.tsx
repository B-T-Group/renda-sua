import { Box, Button, Stack, Typography } from '@mui/material';
import React, { lazy, Suspense, useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';
import { useClientFlags } from '../../hooks/useClientFlags';
import { appHref, getSiteHostRole } from '../../utils/siteHosts';
import { currentRouteReturnTo } from '../../utils/logoutNavigation';

const LoginMethodDialog = lazy(() => import('./LoginMethodDialog'));

export function marketplaceHref(): string {
  return getSiteHostRole() === 'combined' ? '/items' : appHref('/');
}

const SignedOutPrompt: React.FC = () => {
  const { t } = useTranslation();
  const location = useLocation();
  const [open, setOpen] = useState(true);
  const close = useCallback(() => setOpen(false), []);
  const { loaded } = useClientFlags();
  const returnTo = currentRouteReturnTo(location);

  return (
    <Box
      display="flex"
      flexDirection="column"
      justifyContent="center"
      alignItems="center"
      minHeight="50vh"
      gap={2}
      px={2}
    >
      <Typography variant="h5" component="h2" textAlign="center">
        {t('auth.signInRequired.title', 'Sign in required')}
      </Typography>
      <Typography variant="body1" color="text.secondary" textAlign="center">
        {t(
          'auth.signInRequired.description',
          'Sign in to view this page. We’ll bring you back here afterwards.'
        )}
      </Typography>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
        <Button variant="contained" size="large" onClick={() => setOpen(true)}>
          {t('auth.signInRequired.cta', 'Sign in')}
        </Button>
        <Button variant="outlined" size="large" href={marketplaceHref()}>
          {t('auth.noPermission.goHome', 'Go to home page')}
        </Button>
      </Stack>
      {loaded && open && (
        <Suspense fallback={null}>
          <LoginMethodDialog open={open} onClose={close} returnTo={returnTo} />
        </Suspense>
      )}
    </Box>
  );
};

export default SignedOutPrompt;

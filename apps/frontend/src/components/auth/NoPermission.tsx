import { Lock } from '@mui/icons-material';
import { Box, Button, Stack, Typography } from '@mui/material';
import React, { lazy, Suspense, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useOptionalSessionAuth } from '../../contexts/SessionAuthContext';
import { appHref } from '../../utils/siteHosts';

const SignedOutPrompt = lazy(() => import('./SignedOutPrompt'));

interface NoPermissionProps {
  message?: React.ReactNode;
}

const NoPermission: React.FC<NoPermissionProps> = ({ message }) => {
  const { t } = useTranslation();
  const session = useOptionalSessionAuth();
  const [switching, setSwitching] = useState(false);

  if (
    session &&
    !session.isAuthenticated &&
    !session.isLoading &&
    session.isSessionReady
  ) {
    return (
      <Suspense fallback={null}>
        <SignedOutPrompt />
      </Suspense>
    );
  }

  return (
    <Box
      display="flex"
      flexDirection="column"
      justifyContent="center"
      alignItems="center"
      minHeight="50vh"
      gap={2}
      px={2}
      py={4}
    >
      <Lock color="action" sx={{ fontSize: 64 }} />
      <Typography variant="h5" component="h2" textAlign="center">
        {t('auth.noPermission.title', 'You don’t have access to this page')}
      </Typography>
      <Typography variant="body1" color="text.secondary" textAlign="center">
        {message ||
          t(
            'auth.noPermission.description',
            'Your account doesn’t have permission to view this page. Switch to another account or go to the home page.'
          )}
      </Typography>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
        {session?.isAuthenticated && (
          <Button
            variant="contained"
            size="large"
            disabled={switching}
            onClick={() => {
              setSwitching(true);
              void session
                .logout({ reason: 'switch' })
                .catch(() => setSwitching(false));
            }}
          >
            {t('auth.noPermission.switchAccount', 'Switch account')}
          </Button>
        )}
        <Button variant="outlined" size="large" href={appHref('/')}>
          {t('auth.noPermission.goHome', 'Go to home page')}
        </Button>
      </Stack>
    </Box>
  );
};

export default NoPermission;

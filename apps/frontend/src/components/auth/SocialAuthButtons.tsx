import { Box, Button, Divider, Stack, Typography } from '@mui/material';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  buildWebSocialStartUrl,
  fetchSocialProviders,
  type SocialProvider,
  type SocialProvidersStatus,
} from '../../utils/socialAuthApi';
import { capturePostHogEvent } from '../../utils/posthog';

export interface SocialAuthButtonsProps {
  surface: 'login' | 'signup';
  intent?: string;
  /** Business activities chosen before signup (store, restaurant, rentals). */
  activities?: string[];
  referralCode?: string;
  returnTo?: string;
  draftId?: string;
  /** Optional async hook run before redirect (e.g. persist server draft). Return draftId or null to abort. */
  onBeforeStart?: (provider: SocialProvider) => Promise<string | null | undefined>;
  disabled?: boolean;
}

const GoogleIcon: React.FC = () => (
  <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844a4.14 4.14 0 0 1-1.796 2.716v2.259h2.908c1.702-1.567 2.684-3.875 2.684-6.615z"
    />
    <path
      fill="#34A853"
      d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9 18z"
    />
    <path
      fill="#FBBC05"
      d="M3.964 10.71A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.71V4.958H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.042l3.007-2.332z"
    />
    <path
      fill="#EA4335"
      d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 0 0 .957 4.958L3.964 7.29C4.672 5.163 6.656 3.58 9 3.58z"
    />
  </svg>
);

const AppleIcon: React.FC = () => (
  <svg width="18" height="18" viewBox="0 0 18 18" fill="currentColor" aria-hidden="true">
    <path d="M13.54 9.54c-.02-1.93 1.58-2.86 1.65-2.91-.9-1.32-2.3-1.49-2.8-1.51-1.19-.12-2.32.7-2.93.7-.61 0-1.54-.68-2.54-.66-1.31.02-2.52.76-3.19 1.93-1.36 2.36-.35 5.85.98 7.77.65.94 1.42 1.99 2.44 1.95.98-.04 1.35-.63 2.54-.63 1.19 0 1.52.63 2.55.61 1.06-.02 1.72-.96 2.36-1.9.74-1.09 1.05-2.14 1.07-2.19-.02-.01-2.11-.81-2.13-3.16zM11.61 3.85c.54-.66.91-1.57.81-2.48-.78.03-1.73.52-2.29 1.18-.5.58-.94 1.51-.82 2.4.87.07 1.76-.44 2.3-1.1z" />
  </svg>
);

export const SocialAuthButtons: React.FC<SocialAuthButtonsProps> = ({
  surface,
  intent,
  activities,
  referralCode,
  returnTo,
  draftId,
  onBeforeStart,
  disabled = false,
}) => {
  const { t, i18n } = useTranslation();
  const isFr = i18n?.language?.toLowerCase().startsWith('fr');
  const [providers, setProviders] = useState<SocialProvidersStatus>({
    google: false,
    apple: false,
  });

  useEffect(() => {
    let active = true;
    void fetchSocialProviders().then((status) => {
      if (active) setProviders(status);
    });
    return () => {
      active = false;
    };
  }, []);

  if (!providers.google && !providers.apple) {
    return null;
  }

  const [starting, setStarting] = useState(false);

  const handleStart = async (provider: SocialProvider) => {
    if (starting) return;
    let resolvedDraftId = draftId;
    if (onBeforeStart) {
      setStarting(true);
      try {
        const res = await onBeforeStart(provider);
        if (res === null) {
          setStarting(false);
          return;
        }
        if (typeof res === 'string' && res) {
          resolvedDraftId = res;
        }
      } catch {
        setStarting(false);
        return;
      }
    }
    capturePostHogEvent?.('auth_social_started', {
      provider,
      surface,
      platform: 'web',
    });
    const url = buildWebSocialStartUrl({
      provider,
      intent,
      activities,
      referralCode,
      returnTo,
      surface,
      draftId: resolvedDraftId,
    });
    window.location.assign(url);
  };

  return (
    <Box sx={{ width: '100%' }}>
      <Stack spacing={1.25}>
        {providers.google && (
          <Button
            type="button"
            variant="outlined"
            fullWidth
            disabled={disabled || starting}
            onClick={() => void handleStart('google')}
            startIcon={<GoogleIcon />}
            sx={{
              height: 46,
              borderRadius: 2,
              textTransform: 'none',
              fontWeight: 600,
              color: 'text.primary',
              borderColor: 'divider',
              bgcolor: 'background.paper',
              '&:hover': { bgcolor: 'action.hover', borderColor: 'text.secondary' },
            }}
          >
            {t(
              'auth.social.continueWithGoogle',
              isFr ? 'Continuer avec Google' : 'Continue with Google'
            )}
          </Button>
        )}
        {providers.apple && (
          <Button
            type="button"
            variant="contained"
            fullWidth
            disabled={disabled || starting}
            onClick={() => void handleStart('apple')}
            startIcon={<AppleIcon />}
            sx={{
              height: 46,
              borderRadius: 2,
              textTransform: 'none',
              fontWeight: 600,
              bgcolor: '#111111',
              color: '#FFFFFF',
              '&:hover': { bgcolor: '#2A2A2A' },
            }}
          >
            {t(
              'auth.social.continueWithApple',
              isFr ? 'Continuer avec Apple' : 'Continue with Apple'
            )}
          </Button>
        )}
      </Stack>

      <Divider sx={{ my: 2 }}>
        <Typography variant="caption" color="text.secondary">
          {t('auth.social.orDivider', isFr ? 'ou' : 'or')}
        </Typography>
      </Divider>
    </Box>
  );
};

export default SocialAuthButtons;

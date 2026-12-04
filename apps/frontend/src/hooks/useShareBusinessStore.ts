import { useSnackbar } from 'notistack';
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useUserProfileContext } from '../contexts/UserProfileContext';
import { shareStorefront } from '../utils/shareStorefront';

/** Share the business storefront link (system share sheet, or copy as a fallback). */
export function useShareBusinessStore(): () => Promise<void> {
  const { t } = useTranslation();
  const { profile } = useUserProfileContext();
  const { enqueueSnackbar } = useSnackbar();
  const businessId = profile?.business?.id;
  const name = profile?.business?.name ?? '';

  return useCallback(async () => {
    if (!businessId) return;
    try {
      const result = await shareStorefront({
        businessId,
        name,
        shareMessage: t('stores.shareMessage', 'Check out {{name}} on Rendasua: {{url}}', {
          name,
          url: `${window.location.origin}/store/${businessId}`,
        }),
      });
      if (result === 'copied') enqueueSnackbar(t('business.home.shareCopied', 'Link copied'), { variant: 'success' });
    } catch {
      // The share sheet was closed without sharing.
    }
  }, [businessId, enqueueSnackbar, name, t]);
}

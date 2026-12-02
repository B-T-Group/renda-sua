import { Apple } from '@mui/icons-material';
import { Box, Button, Stack, Typography, useMediaQuery, useTheme } from '@mui/material';
import React, { lazy, Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { useTrackSiteEvent, SITE_EVENT_INVENTORY_BROWSE_MORE_CLICK } from '../../hooks/useTrackSiteEvent';
import { APP_STORE_URL, PLAY_STORE_URL, useAppStoreLinks } from '../../hooks/useAppStoreLinks';

const QRCode = lazy(() => import('qrcode.react').then((m) => ({ default: m.QRCodeSVG })));

export type AppStoreBadgesVariant = 'default' | 'compact' | 'withQr' | 'dark';

interface AppStoreBadgesProps {
  variant?: AppStoreBadgesVariant;
  sourceSection?: string;
  direction?: 'row' | 'column';
}

/** Official-style Google Play triangle mark. */
const GooglePlayIcon: React.FC<{ size?: number }> = ({ size = 22 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    aria-hidden="true"
  >
    <path
      fill="#EA4335"
      d="M3.6 2.3c-.3.2-.6.6-.6 1.1v17.2c0 .5.3.9.6 1.1l9.5-9.7L3.6 2.3z"
    />
    <path
      fill="#FBBC04"
      d="M16.1 14.9 13.1 12l-9.5 9.7c.4.2.8.2 1.2 0l11.3-6.5v-.3z"
    />
    <path
      fill="#4285F4"
      d="M20.7 10.6 16.1 8 13.1 11l3 2.9 4.6-2.6c.9-.5.9-1.4 0-1.7z"
    />
    <path
      fill="#34A853"
      d="M13.1 12 16.1 9 4.8 2.3C4.4 2.1 4 2.1 3.6 2.3L13.1 12z"
    />
  </svg>
);

const AppStoreBadges: React.FC<AppStoreBadgesProps> = ({
  variant = 'default',
  sourceSection = 'unknown',
  direction,
}) => {
  const { t } = useTranslation();
  const theme = useTheme();
  const { trackSiteEvent } = useTrackSiteEvent();
  const isDesktop = useMediaQuery(theme.breakpoints.up('lg'));
  const { detectedOS } = useAppStoreLinks();

  const isCompact = variant === 'compact';
  const isDark = variant === 'dark';
  const showQr = variant === 'withQr' && isDesktop;

  const handleStoreClick = (store: 'appStore' | 'playStore', url: string) => {
    void trackSiteEvent({
      eventType: SITE_EVENT_INVENTORY_BROWSE_MORE_CLICK,
      metadata: { action: 'download_click', store, source_section: sourceSection },
    });
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const labelColor = isDark ? '#fff' : '#fff';
  const captionColor = isDark ? 'rgba(255,255,255,0.85)' : 'rgba(255,255,255,0.85)';

  const buttonSx = {
    borderRadius: 999,
    px: isCompact ? 1.75 : 2.25,
    py: isCompact ? 1 : 1.25,
    minHeight: isCompact ? 44 : 52,
    textTransform: 'none' as const,
    fontWeight: 600,
    fontSize: isCompact ? '0.75rem' : '0.875rem',
    gap: 1,
    minWidth: isCompact ? 132 : 156,
    justifyContent: 'flex-start',
    alignItems: 'center',
    boxShadow: isDark ? 'none' : '0 2px 8px rgba(0,0,0,0.18)',
    '& .MuiButton-startIcon': {
      margin: 0,
      display: 'flex',
      alignItems: 'center',
      color: labelColor,
      '& > *:nth-of-type(1)': { fontSize: isCompact ? 22 : 26 },
    },
    ...(isDark
      ? {
          bgcolor: 'rgba(255,255,255,0.14)',
          color: '#fff',
          border: '1.5px solid rgba(255,255,255,0.75)',
          '&:hover': {
            bgcolor: 'rgba(255,255,255,0.22)',
            borderColor: '#fff',
          },
        }
      : {
          bgcolor: '#000',
          color: '#fff',
          border: '1.5px solid #000',
          '&:hover': { bgcolor: '#1a1a1a', borderColor: '#1a1a1a' },
        }),
  };

  const labelBlock = (caption: string, title: string) => (
    <Box sx={{ textAlign: 'left', color: labelColor }}>
      {!isCompact && (
        <Typography
          component="span"
          sx={{
            display: 'block',
            color: captionColor,
            fontSize: '0.65rem',
            lineHeight: 1.1,
            fontWeight: 500,
          }}
        >
          {caption}
        </Typography>
      )}
      <Typography
        component="span"
        sx={{
          display: 'block',
          color: labelColor,
          fontWeight: 700,
          fontSize: isCompact ? '0.8rem' : '0.95rem',
          lineHeight: 1.2,
        }}
      >
        {title}
      </Typography>
    </Box>
  );

  const iosFirst = detectedOS !== 'android';

  const iosButton = (
    <Button
      variant="contained"
      onClick={() => handleStoreClick('appStore', APP_STORE_URL)}
      startIcon={<Apple sx={{ color: labelColor }} />}
      sx={buttonSx}
      aria-label={t('common.downloadOnAppStore', 'Download on the App Store')}
    >
      {labelBlock(t('common.downloadOn', 'Download on the'), 'App Store')}
    </Button>
  );

  const androidButton = (
    <Button
      variant="contained"
      onClick={() => handleStoreClick('playStore', PLAY_STORE_URL)}
      startIcon={<GooglePlayIcon size={isCompact ? 18 : 22} />}
      sx={buttonSx}
      aria-label={t('common.getOnGooglePlay', 'Get it on Google Play')}
    >
      {labelBlock(t('common.getItOn', 'Get it on'), 'Google Play')}
    </Button>
  );

  const resolvedDirection = direction ?? 'row';

  return (
    <Stack
      direction="row"
      useFlexGap
      spacing={2}
      alignItems="center"
      flexWrap="wrap"
    >
      <Stack
        direction={resolvedDirection}
        spacing={1.5}
        flexWrap="wrap"
        useFlexGap
        alignItems="center"
      >
        {iosFirst ? iosButton : androidButton}
        {iosFirst ? androidButton : iosButton}
      </Stack>

      {showQr && (
        <Box
          sx={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 0.5,
            ml: 1,
          }}
        >
          <Box
            sx={{
              p: 1,
              bgcolor: '#fff',
              borderRadius: 1.5,
              boxShadow: '0 2px 8px rgba(0,0,0,0.12)',
            }}
          >
            <Suspense fallback={<Box sx={{ width: 80, height: 80, bgcolor: 'grey.100', borderRadius: 1 }} />}>
              <QRCode
                value={APP_STORE_URL}
                size={80}
                level="M"
                aria-label="QR code to download Rendasua app"
              />
            </Suspense>
          </Box>
          <Typography
            variant="caption"
            sx={{
              color: isDark ? 'rgba(255,255,255,0.75)' : 'text.secondary',
              textAlign: 'center',
              fontSize: '0.65rem',
            }}
          >
            {t('common.scanToDownload', 'Scan to download')}
          </Typography>
        </Box>
      )}
    </Stack>
  );
};

export default AppStoreBadges;

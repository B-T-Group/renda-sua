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

/** White Play mark for dark/black badges (matches Apple mark treatment). */
const GooglePlayIcon: React.FC<{ size?: number; color?: string }> = ({
  size = 22,
  color = '#fff',
}) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
    <path fill={color} d="M8 5.14v13.72L19 12 8 5.14z" />
  </svg>
);

const labelSx = {
  display: 'block',
  color: '#fff !important',
  WebkitTextFillColor: '#fff',
} as const;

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

  const buttonSx = {
    borderRadius: 999,
    px: isCompact ? 1.75 : 2.25,
    py: isCompact ? 1 : 1.25,
    minHeight: isCompact ? 44 : 52,
    textTransform: 'none' as const,
    fontWeight: 600,
    gap: 1,
    minWidth: isCompact ? 132 : 156,
    justifyContent: 'flex-start',
    alignItems: 'center',
    boxShadow: isDark ? 'none' : '0 2px 8px rgba(0,0,0,0.18)',
    color: '#fff !important',
    '& *': { color: '#fff !important', WebkitTextFillColor: '#fff' },
    '& .MuiButton-startIcon': {
      margin: 0,
      color: '#fff !important',
      '& svg': { color: '#fff !important', fill: '#fff' },
    },
    ...(isDark
      ? {
          bgcolor: 'rgba(255,255,255,0.14)',
          border: '1.5px solid rgba(255,255,255,0.85)',
          '&:hover': {
            bgcolor: 'rgba(255,255,255,0.22)',
            borderColor: '#fff',
          },
        }
      : {
          bgcolor: '#111',
          border: '1.5px solid #111',
          '&:hover': { bgcolor: '#000', borderColor: '#000' },
        }),
  };

  const labelBlock = (caption: string, title: string) => (
    <Box sx={{ textAlign: 'left' }}>
      {!isCompact && (
        <Box
          component="span"
          sx={{
            ...labelSx,
            display: 'block',
            fontSize: '0.65rem',
            lineHeight: 1.1,
            fontWeight: 500,
            opacity: 0.9,
          }}
        >
          {caption}
        </Box>
      )}
      <Box
        component="span"
        sx={{
          ...labelSx,
          display: 'block',
          fontWeight: 700,
          fontSize: isCompact ? '0.8rem' : '0.95rem',
          lineHeight: 1.2,
        }}
      >
        {title}
      </Box>
    </Box>
  );

  const iosFirst = detectedOS !== 'android';
  const iconSize = isCompact ? 18 : 22;

  const iosButton = (
    <Button
      variant="contained"
      disableElevation
      onClick={() => handleStoreClick('appStore', APP_STORE_URL)}
      startIcon={<Apple sx={{ fontSize: iconSize, color: '#fff' }} />}
      sx={buttonSx}
      aria-label={t('common.downloadOnAppStore', 'Download on the App Store')}
    >
      {labelBlock(t('common.downloadOn', 'Download on the'), 'App Store')}
    </Button>
  );

  const androidButton = (
    <Button
      variant="contained"
      disableElevation
      onClick={() => handleStoreClick('playStore', PLAY_STORE_URL)}
      startIcon={<GooglePlayIcon size={iconSize} color="#fff" />}
      sx={buttonSx}
      aria-label={t('common.getOnGooglePlay', 'Get it on Google Play')}
    >
      {labelBlock(t('common.getItOn', 'Get it on'), 'Google Play')}
    </Button>
  );

  const resolvedDirection = direction ?? 'row';

  return (
    <Stack direction="row" useFlexGap spacing={2} alignItems="center" flexWrap="wrap">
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
        <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 0.5 }}>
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

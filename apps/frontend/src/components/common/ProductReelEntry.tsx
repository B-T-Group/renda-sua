import {
  Close as CloseIcon,
  PlayArrow as PlayArrowIcon,
} from '@mui/icons-material';
import { Box, ButtonBase, Dialog, IconButton, Typography } from '@mui/material';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { ReelVideo } from './ReelVideo';
import { useApiClient } from '../../hooks/useApiClient';
import { useClientFlags } from '../../hooks/useClientFlags';
import { useProductReel } from '../../hooks/useProductReel';

const VIEW_THRESHOLD_MS = 3000;

interface Props {
  inventoryItemId: string | null | undefined;
  productName: string;
}

/**
 * "Watch reel" pill over the product photo plus the player dialog.
 * Renders nothing unless the product has a live reel.
 */
export function ProductReelEntry({ inventoryItemId, productName }: Props) {
  const { t } = useTranslation();
  const { flags } = useClientFlags();
  const apiClient = useApiClient();
  const reel = useProductReel(inventoryItemId, flags.reels_enabled === true);
  const [open, setOpen] = React.useState(false);
  const startedAtRef = React.useRef(0);
  const sessionRef = React.useRef(
    `pdp-${Date.now()}-${Math.random().toString(36).slice(2)}`
  );

  const close = React.useCallback(() => {
    setOpen(false);
    if (!reel || !apiClient) return;
    const watchTimeMs = Date.now() - startedAtRef.current;
    if (watchTimeMs < VIEW_THRESHOLD_MS) return;
    void apiClient
      .post(`/reels/${reel.id}/view`, {
        watchTimeMs,
        sessionId: sessionRef.current,
      })
      .catch(() => undefined);
  }, [apiClient, reel]);

  if (!reel) return null;
  const label = t('items.watchReel', 'Watch reel');

  return (
    <>
      <ButtonBase
        onClick={() => {
          startedAtRef.current = Date.now();
          setOpen(true);
        }}
        aria-label={label}
        sx={{
          position: 'absolute',
          left: 12,
          bottom: 12,
          zIndex: 2,
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          py: 0.5,
          pl: 0.5,
          pr: 1.75,
          borderRadius: 999,
          bgcolor: 'primary.main',
          color: 'common.white',
          boxShadow: 3,
          '&:hover': { bgcolor: 'primary.dark' },
        }}
      >
        <Box
          sx={{
            width: 28,
            height: 28,
            borderRadius: '50%',
            bgcolor: 'common.white',
            color: 'primary.main',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <PlayArrowIcon fontSize="small" />
        </Box>
        <Typography
          component="span"
          variant="body2"
          sx={{ fontWeight: 700, color: 'common.white' }}
        >
          {label}
        </Typography>
      </ButtonBase>
      <Dialog
        open={open}
        onClose={close}
        maxWidth="xs"
        fullWidth
        PaperProps={{ sx: { bgcolor: 'common.black', borderRadius: 2 } }}
      >
        <IconButton
          aria-label={t('items.closeReel', 'Close reel')}
          onClick={close}
          sx={{
            position: 'absolute',
            right: 8,
            top: 8,
            zIndex: 1,
            color: 'common.white',
            bgcolor: 'rgba(0,0,0,0.45)',
            '&:hover': { bgcolor: 'rgba(0,0,0,0.65)' },
          }}
        >
          <CloseIcon />
        </IconButton>
        <ReelVideo
          src={reel.video_url}
          poster={reel.thumbnail_url ?? undefined}
          autoPlay
          loop
          controls
          playsInline
          aria-label={productName}
          sx={{
            display: 'block',
            width: '100%',
            maxHeight: '80vh',
            bgcolor: 'common.black',
          }}
        />
        <Box sx={{ p: 2, color: 'common.white' }}>
          <Typography
            variant="subtitle1"
            sx={{ fontWeight: 700, color: 'common.white' }}
          >
            {productName}
          </Typography>
          {reel.caption ? (
            <Typography
              variant="body2"
              sx={{ color: 'common.white', opacity: 0.85, mt: 0.5 }}
            >
              {reel.caption}
            </Typography>
          ) : null}
        </Box>
      </Dialog>
    </>
  );
}

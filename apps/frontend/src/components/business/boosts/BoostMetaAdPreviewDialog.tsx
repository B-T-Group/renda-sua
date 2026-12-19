import CloseIcon from '@mui/icons-material/Close';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import { Box, CircularProgress, Dialog, DialogContent, DialogTitle, IconButton, Link, Stack, Typography } from '@mui/material';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

const DEFAULT_WIDTH = 360;
const DEFAULT_HEIGHT = 620;

function size(value: number | null | undefined, fallback: number, min: number, max: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.min(Math.max(value, min), max) : fallback;
}

/** Dialog showing Meta's signed ad preview iframe (no Facebook login needed), with an "open in new tab" fallback. */
export function BoostMetaAdPreviewDialog({
  open,
  url,
  width,
  height,
  onClose,
}: {
  open: boolean;
  url: string | null;
  width?: number | null;
  height?: number | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    if (open) setLoaded(false);
  }, [open, url]);
  const w = size(width, DEFAULT_WIDTH, 240, 600);
  const h = size(height, DEFAULT_HEIGHT, 320, 900);
  const title = t('business.boosts.ad.livePreviewTitle', 'Live ad on Meta');

  return (
    <Dialog open={open && !!url} onClose={onClose} maxWidth="xs" fullWidth data-testid="boost-meta-preview-dialog">
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', pr: 1 }}>
        <Typography component="span" variant="h6" fontWeight={700}>
          {title}
        </Typography>
        <IconButton aria-label={t('common.close', 'Close')} onClick={onClose} data-testid="boost-meta-preview-close" edge="end">
          <CloseIcon />
        </IconButton>
      </DialogTitle>
      <DialogContent sx={{ px: { xs: 1, sm: 3 }, pb: 2 }}>
        <Box
          sx={{
            position: 'relative',
            width: '100%',
            maxWidth: w,
            mx: 'auto',
            height: h,
            maxHeight: '75vh',
            borderRadius: 2,
            overflow: 'hidden',
            bgcolor: 'action.hover',
          }}
        >
          {url ? (
            <iframe
              data-testid="boost-meta-preview-iframe"
              src={url}
              title={title}
              width={w}
              height={h}
              sandbox="allow-scripts allow-same-origin allow-popups"
              referrerPolicy="no-referrer"
              onLoad={() => setLoaded(true)}
              style={{ display: 'block', width: '100%', height: '100%', border: 0 }}
            />
          ) : null}
          {!loaded ? (
            <Stack
              data-testid="boost-meta-preview-loading"
              alignItems="center"
              justifyContent="center"
              sx={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
            >
              <CircularProgress size={28} />
            </Stack>
          ) : null}
        </Box>
        {url ? (
          <Box sx={{ textAlign: 'center', mt: 1.5 }}>
            <Link
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="boost-meta-preview-new-tab"
              underline="hover"
              sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, fontSize: 14 }}
            >
              {t('business.boosts.ad.openInNewTab', 'Open in new tab')}
              <OpenInNewIcon sx={{ fontSize: 16 }} />
            </Link>
          </Box>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

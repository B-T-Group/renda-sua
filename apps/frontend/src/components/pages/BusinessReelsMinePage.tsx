import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Container,
  Stack,
  Typography,
} from '@mui/material';
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useApiClient } from '../../hooks/useApiClient';
import SEOHead from '../seo/SEOHead';

type MerchantReel = {
  id: string;
  caption?: string | null;
  subject_title?: string | null;
  moderation_status?: string;
  processing_status?: string;
  is_active?: boolean;
  thumbnail_url?: string | null;
  video_url?: string | null;
  view_count?: number;
  like_count?: number;
};

function reelStatus(
  reel: MerchantReel
): 'live' | 'pending' | 'failed' | 'inactive' {
  if (reel.processing_status === 'failed') return 'failed';
  const ready =
    reel.processing_status === 'ready' && reel.moderation_status === 'approved';
  if (ready && reel.is_active !== false) return 'live';
  if (!ready) return 'pending';
  return 'inactive';
}

const BusinessReelsMinePage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const api = useApiClient();
  const [reels, setReels] = useState<MerchantReel[] | null>(null);
  const [error, setError] = useState(false);

  const load = useCallback(async () => {
    if (!api) return;
    setError(false);
    try {
      const res = await api.get<MerchantReel[] | { success?: boolean; data?: MerchantReel[] }>(
        '/reels/merchant'
      );
      const body = res.data;
      const list = Array.isArray(body)
        ? body
        : Array.isArray(body?.data)
          ? body.data
          : [];
      setReels(list);
    } catch {
      setReels(null);
      setError(true);
    }
  }, [api]);

  useEffect(() => {
    void load();
  }, [load]);

  const title = t('business.dashboard.reelsMine.navTitle', 'My reels');

  return (
    <Container maxWidth="sm" sx={{ mt: 3, mb: 4 }} data-testid="business-reels-mine">
      <SEOHead title={title} description={title} />
      <Typography variant="h5" fontWeight={700} sx={{ mb: 2 }}>
        {title}
      </Typography>

      {error ? (
        <Alert
          severity="error"
          action={
            <Button color="inherit" size="small" onClick={() => void load()}>
              {t('business.dashboard.reelsMine.retry', 'Retry')}
            </Button>
          }
        >
          {t('business.dashboard.reelsMine.loadError', 'Could not load your reels')}
        </Alert>
      ) : reels == null ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
          <CircularProgress />
        </Box>
      ) : reels.length === 0 ? (
        <Box sx={{ py: 4 }}>
          <Typography variant="h6" fontWeight={700}>
            {t('business.dashboard.reelsMine.emptyTitle', 'No reels here yet')}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
            {t(
              'business.dashboard.reelsMine.emptyBody',
              'When you have live reels, they appear here with views and likes.'
            )}
          </Typography>
        </Box>
      ) : (
        <Stack spacing={1.5}>
          {reels.map((reel) => {
            const status = reelStatus(reel);
            const label =
              reel.subject_title?.trim() ||
              reel.caption?.trim() ||
              title;
            return (
              <Stack
                key={reel.id}
                direction="row"
                spacing={1.5}
                alignItems="center"
                sx={{
                  p: 1.5,
                  border: 1,
                  borderColor: 'divider',
                  borderRadius: 2,
                  bgcolor: 'background.paper',
                }}
              >
                <Box
                  component="img"
                  src={reel.thumbnail_url || '/icons/reels-tab-brand.png'}
                  alt=""
                  sx={{
                    width: 64,
                    height: 64,
                    borderRadius: 1,
                    objectFit: 'cover',
                    bgcolor: 'action.hover',
                    flexShrink: 0,
                  }}
                />
                <Box sx={{ minWidth: 0, flex: 1 }}>
                  <Typography variant="subtitle2" fontWeight={700} noWrap>
                    {label}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    {t(`business.dashboard.reelsMine.views`, '{{count}} views', {
                      count: reel.view_count ?? 0,
                    })}
                    {' · '}
                    {t(`business.dashboard.reelsMine.likes`, '{{count}} likes', {
                      count: reel.like_count ?? 0,
                    })}
                  </Typography>
                </Box>
                <Chip
                  size="small"
                  label={t(`business.dashboard.reelsMine.${status}`, status)}
                />
              </Stack>
            );
          })}
        </Stack>
      )}

      <Button
        sx={{ mt: 3, textTransform: 'none', fontWeight: 700 }}
        onClick={() => navigate('/business/dashboard')}
      >
        {t('common.back', 'Back')}
      </Button>
    </Container>
  );
};

export default BusinessReelsMinePage;

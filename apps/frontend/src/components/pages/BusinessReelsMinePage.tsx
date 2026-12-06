import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Container,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Stack,
  Typography,
} from '@mui/material';
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useApiClient } from '../../hooks/useApiClient';
import {
  canRetryAiGeneration,
  canRetryMerchantReel,
  failedAiReelCopy,
} from '../../utils/merchantReelRetry';
import SEOHead from '../seo/SEOHead';

type MerchantReel = {
  id: string;
  caption?: string | null;
  subject_title?: string | null;
  subject_type?: string;
  subject_id?: string;
  generation_source?: string | null;
  moderation_status?: string;
  processing_status?: string;
  processing_error_category?: string | null;
  generation_retry_count?: number;
  can_retry_generation?: boolean;
  source_s3_key?: string | null;
  is_active?: boolean;
  thumbnail_url?: string | null;
  video_url?: string | null;
  view_count?: number;
  like_count?: number;
};

function parseList(body: unknown): MerchantReel[] {
  if (Array.isArray(body)) return body as MerchantReel[];
  if (
    body &&
    typeof body === 'object' &&
    Array.isArray((body as { data?: unknown }).data)
  ) {
    return (body as { data: MerchantReel[] }).data;
  }
  return [];
}

const STATUS_FALLBACK: Record<
  'live' | 'pending' | 'failed' | 'inactive',
  string
> = {
  live: 'Live',
  pending: 'In progress',
  failed: 'Failed',
  inactive: 'Inactive',
};

const STATUS_I18N_KEY: Record<
  'live' | 'pending' | 'failed' | 'inactive',
  'statusLive' | 'statusPending' | 'statusFailed' | 'statusInactive'
> = {
  live: 'statusLive',
  pending: 'statusPending',
  failed: 'statusFailed',
  inactive: 'statusInactive',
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
  const [mutatingId, setMutatingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<MerchantReel | null>(null);

  const load = useCallback(async () => {
    if (!api) return;
    setError(false);
    try {
      const res = await api.get<
        MerchantReel[] | { success?: boolean; data?: MerchantReel[] }
      >('/reels/merchant');
      setReels(parseList(res.data));
    } catch {
      setReels(null);
      setError(true);
    }
  }, [api]);

  useEffect(() => {
    void load();
  }, [load]);

  const onRetry = useCallback(
    async (reel: MerchantReel) => {
      if (!api) return;
      setMutatingId(reel.id);
      setActionError(null);
      const path = canRetryAiGeneration(reel)
        ? `/reels/${encodeURIComponent(reel.id)}/ai-retry`
        : `/reels/${encodeURIComponent(reel.id)}/retry`;
      setReels((prev) =>
        (prev ?? []).map((row) =>
          row.id === reel.id
            ? {
                ...row,
                processing_status: 'generating',
                can_retry_generation: false,
              }
            : row
        )
      );
      try {
        const res = await api.post<MerchantReel>(path, {});
        const body =
          res && typeof res === 'object' && 'data' in res
            ? (res as { data: MerchantReel }).data
            : (res as MerchantReel);
        setReels((prev) =>
          (prev ?? []).map((row) =>
            row.id === reel.id ? { ...row, ...body } : row
          )
        );
      } catch {
        setReels((prev) =>
          (prev ?? []).map((row) => (row.id === reel.id ? reel : row))
        );
        setActionError(
          t('business.dashboard.reelsMine.retryError', 'Could not retry reel')
        );
      } finally {
        setMutatingId(null);
      }
    },
    [api, t]
  );

  const confirmDelete = useCallback(async () => {
    if (!api || !deleteTarget) return;
    const id = deleteTarget.id;
    setMutatingId(id);
    setActionError(null);
    try {
      await api.delete(`/reels/${encodeURIComponent(id)}`);
      setReels((prev) => (prev ?? []).filter((row) => row.id !== id));
      setDeleteTarget(null);
    } catch {
      setActionError(
        t('business.dashboard.reelsMine.deleteError', 'Could not delete reel')
      );
    } finally {
      setMutatingId(null);
    }
  }, [api, deleteTarget, t]);

  const onViewProduct = useCallback(
    (reel: MerchantReel) => {
      if (reel.subject_type === 'item' && reel.subject_id) {
        navigate(`/business/items/${reel.subject_id}`);
        return;
      }
      if (reel.subject_type === 'rental' && reel.subject_id) {
        navigate(`/business/rentals/items/${reel.subject_id}`);
      }
    },
    [navigate]
  );

  const title = t('business.dashboard.reelsMine.navTitle', 'My reels');

  return (
    <Container
      maxWidth="sm"
      sx={{ mt: 3, mb: 4 }}
      data-testid="business-reels-mine"
    >
      <SEOHead title={title} description={title} />
      <Typography variant="h5" fontWeight={700} sx={{ mb: 2 }}>
        {title}
      </Typography>

      {actionError ? (
        <Alert
          severity="error"
          sx={{ mb: 2 }}
          onClose={() => setActionError(null)}
        >
          {actionError}
        </Alert>
      ) : null}

      {error ? (
        <Alert
          severity="error"
          action={
            <Button color="inherit" size="small" onClick={() => void load()}>
              {t('business.dashboard.reelsMine.retry', 'Retry')}
            </Button>
          }
        >
          {t(
            'business.dashboard.reelsMine.loadError',
            'Could not load your reels'
          )}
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
            const failed = status === 'failed';
            const retryable = canRetryMerchantReel(reel);
            const label =
              reel.subject_title?.trim() || reel.caption?.trim() || title;
            const showProduct =
              (reel.subject_type === 'item' ||
                reel.subject_type === 'rental') &&
              !!reel.subject_id;
            const copy = failedAiReelCopy(reel);
            const busy = mutatingId === reel.id;
            return (
              <Stack
                key={reel.id}
                spacing={1}
                sx={{
                  p: 1.5,
                  border: 1,
                  borderColor: 'divider',
                  borderRadius: 2,
                  bgcolor: 'background.paper',
                }}
                data-testid={`reel-card-${reel.id}`}
              >
                <Stack direction="row" spacing={1.5} alignItems="center">
                  {reel.thumbnail_url ? (
                    <Box
                      component="img"
                      src={reel.thumbnail_url}
                      alt=""
                      sx={{
                        width: 64,
                        height: 96,
                        borderRadius: 1,
                        objectFit: 'cover',
                        bgcolor: 'divider',
                        flexShrink: 0,
                      }}
                    />
                  ) : (
                    <Box
                      aria-hidden
                      data-testid="reel-thumb-placeholder"
                      sx={{
                        width: 64,
                        height: 96,
                        borderRadius: 1,
                        bgcolor: 'divider',
                        flexShrink: 0,
                      }}
                    />
                  )}
                  <Box sx={{ minWidth: 0, flex: 1 }}>
                    <Typography variant="subtitle2" fontWeight={700} noWrap>
                      {label}
                    </Typography>
                    <Stack
                      direction="row"
                      spacing={1}
                      alignItems="center"
                      sx={{ mt: 0.5 }}
                    >
                      <Chip
                        size="small"
                        label={t(
                          `business.dashboard.reelsMine.${STATUS_I18N_KEY[status]}`,
                          STATUS_FALLBACK[status]
                        )}
                        color={failed ? 'error' : 'default'}
                      />
                      {reel.generation_source === 'ai' ? (
                        <Typography variant="caption" color="text.secondary">
                          {t('business.dashboard.reelsMine.aiAd', 'AI ad')}
                        </Typography>
                      ) : null}
                    </Stack>
                    {status === 'live' || status === 'inactive' ? (
                      <Typography variant="body2" color="text.secondary">
                        {t(
                          `business.dashboard.reelsMine.views`,
                          '{{count}} views',
                          {
                            count: reel.view_count ?? 0,
                          }
                        )}
                        {' · '}
                        {t(
                          `business.dashboard.reelsMine.likes`,
                          '{{count}} likes',
                          {
                            count: reel.like_count ?? 0,
                          }
                        )}
                      </Typography>
                    ) : null}
                  </Box>
                </Stack>
                {failed ? (
                  <Typography variant="body2" color="error.main">
                    {t(copy.key, copy.fallback)}
                  </Typography>
                ) : null}
                {showProduct ? (
                  <Button
                    size="small"
                    sx={{
                      alignSelf: 'flex-start',
                      textTransform: 'none',
                      fontWeight: 700,
                    }}
                    onClick={() => onViewProduct(reel)}
                  >
                    {t(
                      'business.dashboard.reelsMine.viewProduct',
                      'View product'
                    )}
                  </Button>
                ) : null}
                {failed ? (
                  <Stack direction="row" spacing={1}>
                    {retryable ? (
                      <Button
                        variant="contained"
                        fullWidth
                        disabled={busy}
                        onClick={() => void onRetry(reel)}
                        sx={{ textTransform: 'none', fontWeight: 700 }}
                      >
                        {busy ? (
                          <CircularProgress size={18} color="inherit" />
                        ) : (
                          t(
                            'business.dashboard.reelsMine.tryAgain',
                            'Try again'
                          )
                        )}
                      </Button>
                    ) : null}
                    <Button
                      variant={retryable ? 'outlined' : 'contained'}
                      color={retryable ? 'error' : 'primary'}
                      fullWidth
                      disabled={busy}
                      onClick={() => setDeleteTarget(reel)}
                      sx={{ textTransform: 'none', fontWeight: 700 }}
                    >
                      {t('business.dashboard.reelsMine.delete', 'Delete')}
                    </Button>
                  </Stack>
                ) : null}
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

      <Dialog open={!!deleteTarget} onClose={() => setDeleteTarget(null)}>
        <DialogTitle>
          {t('business.dashboard.reelsMine.deleteTitle', 'Delete this reel?')}
        </DialogTitle>
        <DialogContent>
          <DialogContentText>
            {t(
              'business.dashboard.reelsMine.deleteBody',
              'This removes the failed reel from your list. You can create a new one anytime.'
            )}
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button
            onClick={() => setDeleteTarget(null)}
            sx={{ textTransform: 'none' }}
          >
            {t('common.cancel', 'Cancel')}
          </Button>
          <Button
            color="error"
            onClick={() => void confirmDelete()}
            disabled={mutatingId === deleteTarget?.id}
            sx={{ textTransform: 'none', fontWeight: 700 }}
          >
            {t('business.dashboard.reelsMine.deleteConfirm', 'Delete')}
          </Button>
        </DialogActions>
      </Dialog>
    </Container>
  );
};

export default BusinessReelsMinePage;

import {
  AutoFixHigh as AutoFixHighIcon,
  ChevronRight as ChevronRightIcon,
  ErrorOutline as ErrorOutlineIcon,
  Refresh as RefreshIcon,
} from '@mui/icons-material';
import {
  Box,
  Button,
  Chip,
  CircularProgress,
  Container,
  Paper,
  Stack,
  Typography,
} from '@mui/material';
import { useSnackbar } from 'notistack';
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useAiImageCleanup } from '../../hooks/useAiImageCleanup';
import { useClientFlags } from '../../hooks/useClientFlags';
import {
  pickRetryableFailure,
  setReviewQueueCache,
  tCount,
  type ReviewQueueEntry,
  type ReviewQueueResponse,
} from '../../utils/reviewQueue';
import SEOHead from '../seo/SEOHead';

const GOLD_BG = '#FBEFD0';
const GOLD_TEXT = '#7A5200';

/** One "Ready to review" inbox for cleaned photos and AI suggestions. */
const BusinessReviewQueuePage: React.FC = () => {
  const { t } = useTranslation();
  const { enqueueSnackbar } = useSnackbar();
  const navigate = useNavigate();
  const { getReviewQueue, acceptMany, retryResult } = useAiImageCleanup();
  const { flags } = useClientFlags();
  const backgroundRemovalEnabled = flags.ai_background_removal_enabled === true;
  const [data, setData] = useState<ReviewQueueResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await getReviewQueue({ limit: 50 });
      if (res) {
        setData(res);
        setReviewQueueCache(res.items);
      }
    } catch {
      enqueueSnackbar(
        t('business.reviewQueue.loadFailed', 'Could not load your reviews. Refresh to try again.'),
        { variant: 'error' }
      );
    } finally {
      setLoading(false);
    }
  }, [enqueueSnackbar, getReviewQueue, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const lookRight = data?.looks_right_result_ids ?? [];
  const items = data?.items ?? [];

  const acceptLookRight = async () => {
    setBusy('bulk');
    try {
      const res = await acceptMany(lookRight);
      const done = res.accepted?.length ?? 0;
      enqueueSnackbar(
        res.failed?.length
          ? t('business.reviewQueue.bulkPartial', '{{done}} photos updated. {{left}} still need you.', {
              done,
              left: res.failed.length,
            })
          : tCount(t, 'business.reviewQueue.bulkDone', { count: done }),
        { variant: res.failed?.length ? 'warning' : 'success' }
      );
      await load();
    } catch {
      enqueueSnackbar(t('business.reviewQueue.actionFailed', 'Something went wrong. Try again.'), {
        variant: 'error',
      });
    } finally {
      setBusy(null);
    }
  };

  const retry = async (resultId: string) => {
    setBusy(resultId);
    try {
      await retryResult(resultId);
      enqueueSnackbar(
        t('business.reviewQueue.retryStarted', 'Trying again. We’ll tell you when it’s ready.'),
        { variant: 'success' }
      );
      await load();
    } catch (e: unknown) {
      enqueueSnackbar(
        e instanceof Error ? e.message : t('business.reviewQueue.actionFailed', 'Something went wrong. Try again.'),
        { variant: 'error' }
      );
    } finally {
      setBusy(null);
    }
  };

  if (loading && !data) {
    return (
      <Container maxWidth="md" sx={{ mt: 6, display: 'flex', justifyContent: 'center' }}>
        <CircularProgress />
      </Container>
    );
  }

  const ready = items.filter((i) => i.section === 'ready');
  const attention = items.filter((i) => i.section === 'needs_attention');
  const progress = items.filter((i) => i.section === 'in_progress');
  const total = data?.counts.ready ?? 0;

  return (
    <Container maxWidth="md" sx={{ mt: 4, mb: 6 }}>
      <SEOHead title={t('business.reviewQueue.title', 'Ready to review')} />
      <Typography variant="h5" fontWeight={600}>
        {t('business.reviewQueue.title', 'Ready to review')}
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
        {total > 0
          ? tCount(t, 'business.reviewQueue.subtitle', { count: total })
          : t('business.reviewQueue.empty', 'You’re all caught up. New photos and suggestions show up here.')}
      </Typography>

      {lookRight.length > 0 ? (
        <Paper
          variant="outlined"
          sx={{ mt: 2, p: 2, bgcolor: '#EAF1FB', borderColor: '#D6E4F7', borderRadius: '22px 8px 22px 8px' }}
          data-testid="review-bulk-card"
        >
          <Typography fontWeight={600} sx={{ color: '#0B2E6F' }}>
            {tCount(t, 'business.reviewQueue.bulkTitle', { count: lookRight.length })}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            {t('business.reviewQueue.bulkBody', 'Same product, cleaner background. You can undo any of them later.')}
          </Typography>
          <Button
            variant="contained"
            sx={{ mt: 1.5 }}
            disabled={!!busy}
            startIcon={busy === 'bulk' ? <CircularProgress size={16} color="inherit" /> : <AutoFixHighIcon />}
            onClick={() => void acceptLookRight()}
          >
            {tCount(t, 'business.reviewQueue.bulkCta', { count: lookRight.length })}
          </Button>
        </Paper>
      ) : null}

      <Section title={t('business.reviewQueue.sectionReady', 'Ready for you')} items={ready}>
        {(item) => (
          <QueueRow
            key={item.item_id}
            item={item}
            onOpen={() => navigate(`/business/review/${item.item_id}`)}
          />
        )}
      </Section>

      <Section title={t('business.reviewQueue.sectionNeedsYou', 'Needs you')} items={attention}>
        {(item) => {
          const allFailed = item.photos?.failed ?? [];
          const failed = pickRetryableFailure(allFailed, backgroundRemovalEnabled);
          const cost = failed?.retry_token_cost ?? 0;
          return (
            <Paper
              key={item.item_id}
              variant="outlined"
              sx={{ p: 1.5, mb: 1, display: 'flex', alignItems: 'center', gap: 1.5, bgcolor: '#FFFBF0', borderColor: '#F1D9A0' }}
            >
              <Box sx={{ width: 52, height: 52, borderRadius: 1.5, bgcolor: GOLD_BG, display: 'flex', alignItems: 'center', justifyContent: 'center', color: GOLD_TEXT }}>
                <ErrorOutlineIcon />
              </Box>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography fontWeight={600} noWrap>
                  {item.name}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  {tCount(t, 'business.reviewQueue.failed', { count: item.photos?.failed.length ?? 1 })}
                </Typography>
                <Typography variant="body2" sx={{ color: GOLD_TEXT }}>
                  {allFailed.length > 0 && !failed
                    ? t('business.reviewQueue.retryUnavailable', 'Background removal isn’t available right now.')
                    : cost <= 0
                      ? t('business.reviewQueue.retryFree', 'Trying again is free.')
                      : tCount(t, 'business.reviewQueue.retryCost', { count: cost })}
                </Typography>
              </Box>
              {failed ? (
                <Button
                  variant="outlined"
                  size="small"
                  disabled={!!busy}
                  startIcon={busy === failed.id ? <CircularProgress size={14} /> : <RefreshIcon />}
                  onClick={() => void retry(failed.id)}
                >
                  {t('business.reviewQueue.retry', 'Try again')}
                </Button>
              ) : null}
            </Paper>
          );
        }}
      </Section>

      <Section title={t('business.reviewQueue.sectionInProgress', 'In progress')} items={progress}>
        {(item) => (
          <Paper key={item.item_id} variant="outlined" sx={{ p: 1.5, mb: 1, display: 'flex', alignItems: 'center', gap: 1.5 }}>
            <Thumb url={item.thumbnail_url} faded />
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography fontWeight={600} noWrap>
                {item.name}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {tCount(t, 'business.reviewQueue.cleaning', { count: item.photos?.in_progress_count ?? 1 })}
              </Typography>
            </Box>
            <CircularProgress size={18} />
          </Paper>
        )}
      </Section>
    </Container>
  );
};

const Section: React.FC<{
  title: string;
  items: ReviewQueueEntry[];
  children: (item: ReviewQueueEntry) => React.ReactNode;
}> = ({ title, items, children }) =>
  items.length === 0 ? null : (
    <Box sx={{ mt: 2.5 }}>
      <Typography variant="overline" color="text.secondary" fontWeight={700}>
        {title}
      </Typography>
      <Box sx={{ mt: 0.5 }}>{items.map(children)}</Box>
    </Box>
  );

const Thumb: React.FC<{ url: string | null; faded?: boolean }> = ({ url, faded }) => (
  <Box
    component={url ? 'img' : 'div'}
    {...(url ? { src: url, alt: '' } : {})}
    sx={{ width: 52, height: 52, borderRadius: 1.5, bgcolor: '#EEEAE3', objectFit: 'cover', opacity: faded ? 0.6 : 1, flexShrink: 0 }}
  />
);

const QueueRow: React.FC<{ item: ReviewQueueEntry; onOpen: () => void }> = ({ item, onOpen }) => {
  const { t } = useTranslation();
  const photos = item.photos?.ready ?? [];
  const toCheck = photos.filter((p) => !p.looks_right).length;
  return (
    <Paper
      variant="outlined"
      component="button"
      type="button"
      onClick={onOpen}
      data-testid={`review-row-${item.item_id}`}
      sx={{ p: 1.5, mb: 1, width: '100%', textAlign: 'left', display: 'flex', alignItems: 'center', gap: 1.5, cursor: 'pointer', font: 'inherit', color: 'inherit', bgcolor: 'background.paper' }}
    >
      <Thumb url={item.thumbnail_url} />
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography fontWeight={600} noWrap>
          {item.name}
        </Typography>
        <Stack direction="row" spacing={0.75} useFlexGap flexWrap="wrap" sx={{ mt: 0.75 }}>
          {photos.length ? <Chip size="small" color="primary" variant="outlined" label={tCount(t, 'business.reviewQueue.chipPhotos', { count: photos.length })} /> : null}
          {toCheck ? <GoldChip label={t('business.reviewQueue.chipToCheck', '{{count}} to check', { count: toCheck })} /> : null}
          {item.proposal?.has_title ? <Chip size="small" color="primary" variant="outlined" label={t('business.reviewQueue.chipTitle', 'Title idea')} /> : null}
          {item.proposal?.has_description ? <Chip size="small" color="primary" variant="outlined" label={t('business.reviewQueue.chipDescription', 'Description idea')} /> : null}
          {item.proposal?.has_price ? <Chip size="small" color="primary" variant="outlined" label={t('business.reviewQueue.chipPrice', 'Price idea')} /> : null}
          {item.waiting_on_photo_review ? <GoldChip label={t('business.reviewQueue.waitingChip', 'Waiting for your photo review')} /> : null}
        </Stack>
      </Box>
      <ChevronRightIcon color="disabled" />
    </Paper>
  );
};

const GoldChip: React.FC<{ label: string }> = ({ label }) => (
  <Chip size="small" label={label} sx={{ bgcolor: GOLD_BG, color: GOLD_TEXT, fontWeight: 600 }} />
);

export default BusinessReviewQueuePage;

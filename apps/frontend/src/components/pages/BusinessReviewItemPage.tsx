import { ArrowBack as ArrowBackIcon, Check as CheckIcon, RemoveRedEyeOutlined as EyeIcon, Undo as UndoIcon } from '@mui/icons-material';
import { Box, Button, CircularProgress, Container, Stack, Typography } from '@mui/material';
import { useSnackbar } from 'notistack';
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';
import { useAiImageCleanup } from '../../hooks/useAiImageCleanup';
import {
  getReviewQueueCache,
  getReviewQueueEntry,
  nextReviewItemId,
  orderPhotosForReview,
  reviewablePagerIds,
  setReviewQueueCache,
  splitPhotoDecisions,
  tCount,
} from '../../utils/reviewQueue';
import BeforeAfterSlider from '../business/review/BeforeAfterSlider';
import SEOHead from '../seo/SEOHead';

const GOLD_BG = '#FBEFD0';
const GOLD_TEXT = '#7A5200';

/** One item at a time: compare photos, pick, and move on to the next. */
const BusinessReviewItemPage: React.FC = () => {
  const { t } = useTranslation();
  const { enqueueSnackbar } = useSnackbar();
  const navigate = useNavigate();
  const { itemId } = useParams<{ itemId: string }>();
  const { getReviewQueue, acceptMany, rejectResult } = useAiImageCleanup();
  const [ready, setReady] = useState(getReviewQueueCache().length > 0);
  const [selected, setSelected] = useState(0);
  const [keepOriginal, setKeepOriginal] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

  // Opened from a link: fetch the inbox once so the walk-through has its list.
  useEffect(() => {
    if (ready) return;
    let cancelled = false;
    void getReviewQueue({ limit: 50 })
      .then((res) => {
        if (res) setReviewQueueCache(res.items);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [getReviewQueue, ready]);

  useEffect(() => {
    setSelected(0);
    setKeepOriginal(new Set());
  }, [itemId]);

  const entry = itemId ? getReviewQueueEntry(itemId) : undefined;
  const photos = useMemo(() => orderPhotosForReview(entry?.photos?.ready ?? []), [entry]);
  const ids = reviewablePagerIds(getReviewQueueCache());
  const position = itemId ? ids.indexOf(itemId) : -1;

  const goNext = () => {
    const next = itemId ? nextReviewItemId(ids, itemId) : null;
    navigate(next ? `/business/review/${next}` : '/business/review');
  };

  if (!ready) {
    return (
      <Container maxWidth="sm" sx={{ mt: 6, display: 'flex', justifyContent: 'center' }}>
        <CircularProgress />
      </Container>
    );
  }
  if (!entry || !itemId) {
    return (
      <Container maxWidth="sm" sx={{ mt: 6, textAlign: 'center' }}>
        <Typography sx={{ mb: 2 }}>{t('business.reviewQueue.itemGone', 'This item has already been reviewed.')}</Typography>
        <Button variant="contained" onClick={() => navigate('/business/review')}>
          {t('business.reviewQueue.title', 'Ready to review')}
        </Button>
      </Container>
    );
  }

  const decision = splitPhotoDecisions(photos, keepOriginal);
  const current = photos[selected];
  const toggle = (id: string) =>
    setKeepOriginal((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const applyPhotos = async () => {
    setBusy(true);
    try {
      if (decision.accept.length) {
        const res = await acceptMany(decision.accept);
        if (res.failed?.length) {
          enqueueSnackbar(tCount(t, 'business.reviewQueue.someFailed', { count: res.failed.length }), { variant: 'warning' });
          return;
        }
      }
      await Promise.all(decision.reject.map((id) => rejectResult(id)));
      if (entry.proposal) {
        navigate(`/business/items/${itemId}/ai-proposal`);
        return;
      }
      goNext();
    } catch {
      enqueueSnackbar(t('business.reviewQueue.actionFailed', 'Something went wrong. Try again.'), { variant: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Container maxWidth="sm" sx={{ mt: 3, mb: 6 }}>
      <SEOHead title={t('business.reviewQueue.pagerTitle', 'Review')} />
      <Button startIcon={<ArrowBackIcon />} onClick={() => navigate('/business/review')} sx={{ mb: 1 }}>
        {t('business.reviewQueue.title', 'Ready to review')}
      </Button>
      {position >= 0 ? (
        <Typography variant="caption" fontWeight={700} color="primary" sx={{ display: 'block', letterSpacing: 0.5 }}>
          {t('business.reviewQueue.pagerProgress', '{{current}} of {{total}}', { current: position + 1, total: ids.length })}
        </Typography>
      ) : null}
      <Typography variant="h6" fontWeight={600}>
        {entry.name}
      </Typography>

      {current ? (
        <>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, mb: 1.5 }}>
            {t('business.reviewQueue.photo.dragHint', 'Drag the line to compare. Same product, cleaner background.')}
          </Typography>
          <BeforeAfterSlider
            key={current.id}
            beforeUrl={current.original_image_url}
            afterUrl={current.cleaned_image_url || current.original_image_url}
          />
          {!current.looks_right ? (
            <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 1.5, p: 1, borderRadius: 2, bgcolor: GOLD_BG, color: GOLD_TEXT }}>
              <EyeIcon fontSize="small" />
              <Typography variant="body2" fontWeight={600}>
                {t('business.reviewQueue.photo.worthALook', 'Worth a look: make sure it’s still your product.')}
              </Typography>
            </Stack>
          ) : null}
          <Typography variant="caption" color="text.secondary" fontWeight={600} sx={{ display: 'block', mt: 2, mb: 1 }}>
            {t('business.reviewQueue.photo.stripLabel', 'Click a photo to compare it. Click it again to keep the original.')}
          </Typography>
          <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
            {photos.map((p, i) => {
              const use = !keepOriginal.has(p.id);
              return (
                <Box
                  key={p.id}
                  component="button"
                  type="button"
                  role="checkbox"
                  aria-checked={use}
                  onClick={() => (i === selected ? toggle(p.id) : setSelected(i))}
                  sx={{ position: 'relative', width: 76, p: '2px', border: 2, borderColor: i === selected ? 'primary.main' : 'transparent', borderRadius: 2, bgcolor: 'transparent', cursor: 'pointer', font: 'inherit' }}
                >
                  <Box
                    component="img"
                    src={(use ? p.cleaned_image_url : p.original_thumbnail_url) || p.original_image_url}
                    alt=""
                    sx={{ width: 68, height: 68, borderRadius: 1.5, objectFit: 'cover', bgcolor: '#EEEAE3', display: 'block' }}
                  />
                  <Box sx={{ position: 'absolute', top: 6, right: 6, width: 20, height: 20, borderRadius: '50%', bgcolor: use ? 'primary.main' : '#94A3B8', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    {use ? <CheckIcon sx={{ fontSize: 14 }} /> : <UndoIcon sx={{ fontSize: 14 }} />}
                  </Box>
                  <Typography variant="caption" color="text.secondary">
                    {use ? t('business.reviewQueue.photo.cleaned', 'Cleaned') : t('business.reviewQueue.photo.original', 'Original')}
                  </Typography>
                </Box>
              );
            })}
          </Stack>
        </>
      ) : (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
          {t('business.reviewQueue.onlySuggestions', 'No photos to check here, only suggestions.')}
        </Typography>
      )}

      <Stack spacing={1} sx={{ mt: 3 }}>
        {current ? (
          <Button
            variant="contained"
            size="large"
            disabled={busy}
            startIcon={busy ? <CircularProgress size={16} color="inherit" /> : undefined}
            onClick={() => void applyPhotos()}
          >
            {decision.accept.length > 0
              ? tCount(t, 'business.reviewQueue.photo.useN', { count: decision.accept.length })
              : t('business.reviewQueue.photo.keepOriginals', 'Keep my original photos')}
          </Button>
        ) : (
          <Button variant="contained" size="large" onClick={() => navigate(`/business/items/${itemId}/ai-proposal`)}>
            {t('business.reviewQueue.seeSuggestions', 'See the suggestions')}
          </Button>
        )}
        <Button color="inherit" disabled={busy} onClick={goNext}>
          {t('business.reviewQueue.decideLater', 'Decide later')}
        </Button>
      </Stack>
    </Container>
  );
};

export default BusinessReviewItemPage;

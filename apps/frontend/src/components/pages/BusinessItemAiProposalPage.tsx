import {
  ArrowBack as ArrowBackIcon,
  WarningAmber as WarningAmberIcon,
} from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  FormControlLabel,
  InputAdornment,
  Paper,
  Stack,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import { useSnackbar } from 'notistack';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';
import {
  useItems,
  type BusinessItemAiProposalPayload,
} from '../../hooks/useItems';
import { useAiImageCleanup } from '../../hooks/useAiImageCleanup';
import {
  REVIEW_TITLE_MAX_LENGTH,
  parseProposalDraft,
  proposalChangeCount,
  proposalDraftKey,
  titleCounter,
} from '../../utils/reviewQueue';
import { useUserProfileContext } from '../../contexts/UserProfileContext';
import {
  priceCurrencyLabel,
  priceToInput,
  resolvePriceChoice,
} from '../../utils/aiProposalPrice';
import { pickerMoney } from '../../utils/rentalDayHoursCopy';
import LoadingPage from '../common/LoadingPage';
import SEOHead from '../seo/SEOHead';

const BusinessItemAiProposalPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { enqueueSnackbar } = useSnackbar();
  const navigate = useNavigate();
  const { itemId } = useParams<{ itemId: string }>();
  const { profile } = useUserProfileContext();
  const businessId = profile?.business?.id;
  const {
    fetchItemAiProposal,
    acceptItemAiProposal,
    declineItemAiProposal,
  } = useItems(businessId, { skipInitialItemsFetch: true });
  const { getOpenForItem } = useAiImageCleanup();

  const [data, setData] = useState<BusinessItemAiProposalPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [applyTitle, setApplyTitle] = useState(false);
  const [applyDescription, setApplyDescription] = useState(false);
  const [priceText, setPriceText] = useState('');
  const [cleanupJobOpen, setCleanupJobOpen] = useState(false);
  const [waitingOnPhotos, setWaitingOnPhotos] = useState(false);

  useEffect(() => {
    if (!itemId) return;
    let cancelled = false;
    setLoading(true);
    setData(null);
    setTitle('');
    setDescription('');
    setPriceText('');
    setCleanupJobOpen(false);
    setWaitingOnPhotos(false);

    void (async () => {
      try {
        const [res, open] = await Promise.all([
          fetchItemAiProposal(itemId),
          getOpenForItem(itemId).catch(() => ({
            open: false,
            jobId: null,
            status: null,
            waiting_on_photo_review: false,
          })),
        ]);
        if (cancelled) return;
        setData(res);
        const draft = parseProposalDraft(
          window.localStorage.getItem(proposalDraftKey(itemId))
        );
        setTitle(
          (
            draft?.title ??
            res.proposal?.proposed_title ??
            res.item?.name ??
            ''
          ).slice(0, REVIEW_TITLE_MAX_LENGTH)
        );
        setDescription(
          draft?.description ??
            res.proposal?.proposed_description ??
            res.item?.description ??
            ''
        );
        setApplyTitle(!!res.proposal?.proposed_title);
        setApplyDescription(!!res.proposal?.proposed_description);
        setPriceText(draft?.price ?? priceToInput(res.item?.price));
        setCleanupJobOpen(!!open.open);
        setWaitingOnPhotos(!!open.waiting_on_photo_review);
      } catch (e: any) {
        if (cancelled) return;
        enqueueSnackbar(
          e?.message ||
            t(
              'business.items.aiProposal.loadFailed',
              'Could not load proposal'
            ),
          { variant: 'error' }
        );
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [enqueueSnackbar, fetchItemAiProposal, getOpenForItem, itemId, t]);

  const goBackToItem = () => {
    if (itemId) {
      navigate(`/business/items/${itemId}`);
      return;
    }
    navigate('/business/items');
  };

  const original = data?.item;
  const proposal = data?.proposal;
  const priceReview = proposal?.price_review;
  const showPrice = !!priceReview?.flagged && !!original;
  const currencyCode = original?.currency || 'XAF';
  const money = (amount: number) =>
    pickerMoney(
      amount,
      currencyCode,
      (i18n.language || 'en').toLowerCase().startsWith('fr') ? 'fr' : 'en'
    );
  const currentPrice = original?.price;
  const priceChoice = showPrice
    ? resolvePriceChoice(priceText, currentPrice)
    : ({ kind: 'keep' } as const);
  const changeCount = proposalChangeCount({
    applyTitle,
    hasTitle: !!proposal?.proposed_title,
    applyDescription,
    hasDescription: !!proposal?.proposed_description,
    priceChanged: priceChoice.kind === 'change',
  });
  const counter = titleCounter(title.length);

  // Keep what was typed if the seller leaves and comes back later.
  useEffect(() => {
    if (!itemId || loading || !data) return;
    const handle = window.setTimeout(() => {
      try {
        window.localStorage.setItem(
          proposalDraftKey(itemId),
          JSON.stringify({ title, description, price: priceText })
        );
      } catch {
        // Storage can be full or blocked; the draft is a convenience only.
      }
    }, 400);
    return () => window.clearTimeout(handle);
  }, [itemId, loading, data, title, description, priceText]);

  const clearDraft = () => {
    if (itemId) window.localStorage.removeItem(proposalDraftKey(itemId));
  };

  const onAccept = async (asIs: boolean) => {
    if (!itemId || data?.item?.id !== itemId) return;
    setBusy(true);
    try {
      const edits = asIs
        ? { applyTitle: false, applyDescription: false }
        : {
            applyTitle,
            applyDescription,
            ...(applyTitle ? { title: title.trim() } : {}),
            ...(applyDescription ? { description: description.trim() } : {}),
            ...(priceChoice.kind === 'change'
              ? { applyPrice: true, price: priceChoice.price }
              : {}),
          };
      const ok = await acceptItemAiProposal(itemId, edits);
      if (!ok) throw new Error('Accept failed');
      clearDraft();
      enqueueSnackbar(
        asIs
          ? t(
              'business.items.aiProposal.publishAsIsSuccess',
              'Published without changes'
            )
          : t('business.items.aiProposal.acceptSuccess', 'Proposal accepted'),
        { variant: 'success' }
      );
      goBackToItem();
    } catch (e: any) {
      enqueueSnackbar(
        e?.message ||
          t(
            'business.items.aiProposal.acceptFailed',
            'Could not accept proposal'
          ),
        { variant: 'error' }
      );
    } finally {
      setBusy(false);
    }
  };

  const onDecline = async () => {
    if (!itemId || data?.item?.id !== itemId) return;
    setBusy(true);
    try {
      const ok = await declineItemAiProposal(itemId);
      if (!ok) throw new Error('Decline failed');
      clearDraft();
      enqueueSnackbar(
        t(
          'business.items.aiProposal.declineSuccess',
          'Proposal declined; re-reviewing'
        ),
        { variant: 'success' }
      );
      goBackToItem();
    } catch (e: any) {
      enqueueSnackbar(
        e?.message ||
          t(
            'business.items.aiProposal.declineFailed',
            'Could not decline proposal'
          ),
        { variant: 'error' }
      );
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <LoadingPage message={t('common.loading', 'Loading...')} showProgress />
    );
  }

  const canAct =
    !!itemId &&
    data?.item?.id === itemId &&
    data.item.moderation_status === 'proposal_pending' &&
    !!proposal;

  return (
    <>
      <SEOHead
        title={t('business.items.aiProposal.title', 'Review AI suggestions')}
      />
      <Box sx={{ p: 2, maxWidth: 800, mx: 'auto' }}>
        <Button
          startIcon={<ArrowBackIcon />}
          onClick={goBackToItem}
          sx={{ mb: 2 }}
        >
          {t('common.back', 'Back')}
        </Button>
        <Typography variant="h5" sx={{ fontWeight: 700, mb: 1 }}>
          {t('business.items.aiProposal.title', 'Review AI suggestions')}
        </Typography>
        {waitingOnPhotos ? (
          <Chip
            data-testid="proposal-waiting-chip"
            size="small"
            label={t(
              'business.reviewQueue.waitingChip',
              'Waiting for your photo review'
            )}
            sx={{ mb: 2, bgcolor: '#FBEFD0', color: '#7A5200', fontWeight: 600 }}
          />
        ) : null}
        {proposal?.decision_reason ? (
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            {proposal.decision_reason}
          </Typography>
        ) : null}

        {!canAct ? (
          <Paper sx={{ p: 2 }}>
            <Typography color="text.secondary">
              {t(
                'business.items.aiProposal.notAvailable',
                'No AI proposal is waiting for this item.'
              )}
            </Typography>
          </Paper>
        ) : (
          <Stack spacing={2}>
            {showPrice ? (
              <Paper
                sx={{ p: 2, border: 1, borderColor: 'warning.main' }}
                variant="outlined"
              >
                <Stack direction="row" spacing={1} alignItems="center">
                  <WarningAmberIcon color="warning" fontSize="small" />
                  <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                    {t('business.items.aiProposal.priceTitle', 'Price')}
                  </Typography>
                </Stack>
                <Typography sx={{ mt: 1 }}>
                  {t(
                    'business.items.aiProposal.priceCurrent',
                    'Current price: {{price}}',
                    {
                      price:
                        currentPrice != null ? money(Number(currentPrice)) : '—',
                    }
                  )}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  {priceReview?.message ||
                    t(
                      'business.items.aiProposal.priceConcern',
                      'The AI thinks this price may be wrong.'
                    )}
                </Typography>
                {priceReview?.suggested_price != null ? (
                  <Stack
                    direction="row"
                    spacing={1}
                    alignItems="center"
                    justifyContent="space-between"
                    sx={{ mt: 2 }}
                  >
                    <Typography>
                      {t(
                        'business.items.aiProposal.priceSuggested',
                        'AI suggests {{price}}',
                        { price: money(priceReview.suggested_price) }
                      )}
                    </Typography>
                    <Button
                      variant="outlined"
                      size="small"
                      disabled={busy}
                      onClick={() =>
                        setPriceText(priceToInput(priceReview.suggested_price))
                      }
                    >
                      {t(
                        'business.items.aiProposal.priceUseSuggested',
                        'Use {{price}}',
                        { price: money(priceReview.suggested_price) }
                      )}
                    </Button>
                  </Stack>
                ) : null}
                <TextField
                  fullWidth
                  sx={{ mt: 2 }}
                  label={t('business.items.aiProposal.priceYours', 'Your price')}
                  value={priceText}
                  onChange={(e) => setPriceText(e.target.value)}
                  disabled={busy}
                  error={priceChoice.kind === 'invalid'}
                  inputProps={{ inputMode: 'decimal' }}
                  InputProps={{
                    endAdornment: (
                      <InputAdornment position="end">
                        {priceCurrencyLabel(currencyCode)}
                      </InputAdornment>
                    ),
                  }}
                  helperText={
                    priceChoice.kind === 'invalid'
                      ? t(
                          'business.items.aiProposal.priceInvalid',
                          'Enter a price above 0.'
                        )
                      : priceChoice.kind === 'change'
                        ? t(
                            'business.items.aiProposal.priceWillChange',
                            'Your price will change to {{price}}.',
                            { price: money(priceChoice.price) }
                          )
                        : t(
                            'business.items.aiProposal.priceKeep',
                            'Leave it as is to keep your current price.'
                          )
                  }
                />
              </Paper>
            ) : null}
            <Paper sx={{ p: 2 }}>
              <Typography variant="caption" color="text.secondary">
                {t('business.items.aiProposal.currentTitle', 'Current title')}
              </Typography>
              <Typography sx={{ mb: 1 }}>{original?.name}</Typography>
              {proposal?.proposed_title ? (
                <>
                  <FormControlLabel
                    control={
                      <Switch
                        checked={applyTitle}
                        onChange={(e) => setApplyTitle(e.target.checked)}
                        disabled={busy}
                      />
                    }
                    label={t(
                      'business.items.aiProposal.applyTitle',
                      'Use AI suggested title'
                    )}
                  />
                  <TextField
                    fullWidth
                    sx={{ mt: 1 }}
                    label={t(
                      'business.items.aiProposal.suggestedTitle',
                      'Suggested title'
                    )}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    disabled={busy || !applyTitle}
                    inputProps={{ maxLength: REVIEW_TITLE_MAX_LENGTH }}
                    helperText={
                      counter.visible ? (
                        <Box
                          component="span"
                          data-testid="proposal-title-counter"
                          sx={{
                            display: 'block',
                            textAlign: 'right',
                            fontWeight: counter.warn ? 600 : 400,
                            color: counter.warn ? '#7A5200' : 'text.secondary',
                          }}
                        >
                          {t('business.reviewQueue.titleCounter', '{{count}}/{{max}}', {
                            count: title.length,
                            max: REVIEW_TITLE_MAX_LENGTH,
                          })}
                        </Box>
                      ) : undefined
                    }
                  />
                </>
              ) : null}
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{ display: 'block', mt: 2 }}
              >
                {t(
                  'business.items.aiProposal.currentDescription',
                  'Current description'
                )}
              </Typography>
              <Typography sx={{ mb: 1, whiteSpace: 'pre-wrap' }}>
                {original?.description || '—'}
              </Typography>
              {proposal?.proposed_description ? (
                <>
                  <FormControlLabel
                    control={
                      <Switch
                        checked={applyDescription}
                        onChange={(e) => setApplyDescription(e.target.checked)}
                        disabled={busy}
                      />
                    }
                    label={t(
                      'business.items.aiProposal.applyDescription',
                      'Use AI suggested description'
                    )}
                  />
                  <TextField
                    fullWidth
                    multiline
                    minRows={4}
                    sx={{ mt: 1 }}
                    label={t(
                      'business.items.aiProposal.suggestedDescription',
                      'Suggested description'
                    )}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    disabled={busy || !applyDescription}
                  />
                </>
              ) : null}
            </Paper>

            {!cleanupJobOpen ? (
              <Alert severity="info">
                {t(
                  'business.items.aiProposal.cleanupHint',
                  "Want cleaner photos? You can run AI photo cleanup (uses AI tokens) anytime from the item's Images tab — it never runs automatically."
                )}
              </Alert>
            ) : null}
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
              <Button
                variant="contained"
                disabled={busy || priceChoice.kind === 'invalid'}
                onClick={() => void onAccept(changeCount === 0)}
                startIcon={busy ? <CircularProgress size={16} /> : undefined}
              >
                {changeCount > 0
                  ? t(
                      'business.reviewQueue.publishWithChanges',
                      'Publish with {{count}} changes',
                      { count: changeCount }
                    )
                  : t(
                      'business.items.aiProposal.publishAsIs',
                      'Publish without changes'
                    )}
              </Button>
              <Button
                variant="text"
                color="inherit"
                disabled={busy}
                onClick={() => void onDecline()}
              >
                {t(
                  'business.reviewQueue.askNewSuggestion',
                  'Ask for a new suggestion'
                )}
              </Button>
            </Stack>
            <Typography variant="caption" color="text.secondary">
              {t(
                'business.items.aiProposal.actionsHint',
                'Declining sends your item back for another AI review.'
              )}
            </Typography>
          </Stack>
        )}
      </Box>
    </>
  );
};

export default BusinessItemAiProposalPage;

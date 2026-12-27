import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Container,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Paper,
  Stack,
  Typography,
} from '@mui/material';
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import SEOHead from '../seo/SEOHead';
import { BoostUnavailable } from '../business/boosts/BoostUnavailable';
import { eligibilityFromBoostError } from '../../utils/boostEligibility';
import { useUserProfileContext } from '../../contexts/UserProfileContext';
import {
  BOOST_ACCENT,
  BoostBudgetCard,
  BoostKpiCard,
  BoostStatsHero,
  BoostStatsSkeleton,
  BoostStoreViewsCard,
  BoostTopViewedItemsCard,
  BoostSyncNote,
  BoostChoiceCard,
  BoostOnBehalfBanner,
  BoostDailyBars,
  BoostStatusPill,
  BoostTimeline,
  BoostYourAdSection,
} from '../business/boosts/BoostParts';
import {
  boostErrorMessage,
  boostErrorStatus,
  boostTargetLocations,
  invalidateBoost,
  storeBoostEligibility,
  useBoost,
  useBoostEligibility,
  useBoostApi,
  useBoostCatalogPreview,
  useBoostLocations,
  useBoostPackages,
  useBoostStats,
  useBoostTarget,
} from '../../hooks/useBusinessBoosts';
import {
  boostAutoRefundDate,
  boostCanCancel,
  boostIsCityTarget,
  boostCanPause,
  boostCanResume,
  boostCancelNeedsMomoNote,
  boostCanRetryPayment,
  boostHasMetaAd,
  boostShowsAd,
  boostHasStats,
  boostOnBehalfBusinessId,
  boostScopeBusinessId,
  boostScopedPath,
  boostOffersUnspentChoice,
  boostSpentPercent,
  boostStage,
  boostUnspentAmount,
  formatBoostMoney,
} from '../../utils/businessBoosts';
import { boostBudgetParts, formatBoostStartDate } from '../../utils/boostStatsView';
import { boostPackageName } from './BusinessBoostsPage';

const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

/** One boost: where it is (review, live, done, rejected), its stats once it ran, and what to do next. */
const BusinessBoostDetailPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const navigate = useNavigate();
  const { boostId = '' } = useParams<{ boostId: string }>();
  const justCancelled = !!(useLocation().state as { cancelled?: boolean } | null)?.cancelled;
  const [search] = useSearchParams();
  const routeBusinessId = search.get('businessId');
  const { profile, loading: profileLoading } = useUserProfileContext();
  const api = useBoostApi();
  const boostQ = useBoost(boostId || null, true);
  const boost = boostQ.data;
  // Superuser acting for another business: from ?businessId=, or (no scope in the URL) when the
  // boost belongs to a business that is not the caller's own. Unknown until the boost and profile load.
  const scopeKnown = !!boostScopeBusinessId(routeBusinessId) || (!!boost && !profileLoading);
  const forBusinessId = scopeKnown ? boostOnBehalfBusinessId(routeBusinessId, boost?.business_id, profile?.business?.id) : null;
  const onBehalf = !!forBusinessId;
  const stage = boostStage(boost?.status);
  // Every stage except cancelled shows the "Your ad" preview (products load alongside the boost, never blocking stats).
  const showsAd = !!boost && boostShowsAd(stage);
  const eligibilityQ = useBoostEligibility(
    forBusinessId,
    boost && scopeKnown && !boostQ.refreshing ? 'missing' : 'passive',
    boost?.business_id
  );
  const eligibility = scopeKnown ? eligibilityQ.data : null;
  const canPromote = eligibility?.eligible === true;
  const previewQ = useBoostCatalogPreview(showsAd && scopeKnown && canPromote, forBusinessId);
  const statsQ = useBoostStats(boost && boostHasStats(stage, boost.activated_at) ? boostId : null);
  const ownLocations = useBoostLocations(!!boost && scopeKnown && !onBehalf);
  const target = useBoostTarget(forBusinessId);
  const targetRows = useMemo(() => boostTargetLocations(target.data), [target.data]);
  const packages = useBoostPackages(!!boost && scopeKnown && canPromote, forBusinessId);
  const [choice, setChoice] = useState<'extend' | 'wallet'>('extend');
  const unspentChoice: 'extend' | 'wallet' = canPromote ? choice : 'wallet';
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(
    justCancelled ? t('business.boosts.cancel.done', 'Boost cancelled') : null
  );
  const [confirmRefund, setConfirmRefund] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [confirmPause, setConfirmPause] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const reload = boostQ.reload;

  useEffect(() => {
    void reload();
  }, [reload]);

  const back = (
    <Button startIcon={<ArrowBackIcon />} onClick={() => navigate(boostScopedPath('/business/boosts', forBusinessId))} sx={{ mb: 1 }}>
      {forBusinessId ? t('business.boosts.onBehalf.listTitle', 'Boosts') : t('business.boosts.nav.list', 'My boosts')}
    </Button>
  );

  if (!boost) {
    return (
      <Container maxWidth="sm" sx={{ mt: 3, mb: 4 }}>
        {back}
        {boostQ.error ? <Alert severity="error">{t('business.boosts.error', 'Something went wrong. Please try again.')}</Alert> : <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}><CircularProgress /></Box>}
      </Container>
    );
  }

  const money = (v: unknown) => formatBoostMoney(num(v), boost.currency, lang);
  const location = (onBehalf ? targetRows : ownLocations.data ?? []).find((l) => l.id === boost.business_location_id);
  const pkgName = boostPackageName(boost, packages.data, lang, t('business.boosts.list.daysName', '{{count}} days', { count: boost.duration_days }));
  const products = previewQ.data?.products ?? [];
  const businessName = (onBehalf ? target.data?.name || location?.name || '' : profile?.business?.name || location?.name || '').trim();
  const spentPct = boostSpentPercent(boost.meta_spend_to_date_cad, boost.meta_spend_cad);
  const unspent = boostUnspentAmount({ adBudget: boost.ad_budget_amount, currency: boost.currency, metaBudgetCad: boost.meta_spend_cad, metaSpentCad: boost.meta_spend_to_date_cad });

  const act = async (fn: () => Promise<string>) => {
    setBusy(true);
    setError(null);
    try {
      setDone(await fn());
      invalidateBoost(boost.id);
      await reload({ force: true });
    } catch (e) {
      const blocked = eligibilityFromBoostError(e);
      if (blocked) storeBoostEligibility(blocked, forBusinessId, boost.business_id);
      setError(boostErrorMessage(e, t('business.boosts.error', 'Something went wrong. Please try again.')));
    } finally {
      setBusy(false);
    }
  };

  const doCancel = async () => {
    if (!api) return;
    setConfirmCancel(false);
    setCancelling(true);
    setError(null);
    setDone(null);
    try {
      await api.cancel(boost.id);
      invalidateBoost(boost.id);
      await reload({ force: true });
      setDone(t('business.boosts.cancel.done', 'Boost cancelled'));
    } catch (e) {
      const status = boostErrorStatus(e);
      invalidateBoost(boost.id);
      await reload({ force: true });
      if (status === 409) {
        setError(t('business.boosts.pay.processing', 'Your card payment is still processing. Please wait a moment.'));
      } else if (status !== 400) {
        setError(boostErrorMessage(e, t('business.boosts.error', 'Something went wrong. Please try again.')));
      }
      // 400: already paid (or no longer cancellable); the reload above shows the boost's current state.
    } finally {
      setCancelling(false);
    }
  };

  const header = (title: string, body?: string, label?: string) => (
    <Stack spacing={0.75} alignItems="center" textAlign="center" sx={{ py: 1 }}>
      <BoostStatusPill stage={stage} label={label} />
      <Typography variant="h5" component="h1">{title}</Typography>
      {body ? <Typography color="text.secondary">{body}</Typography> : null}
    </Stack>
  );
  const facts = (
    <Paper variant="outlined" sx={{ p: 2, borderRadius: 3 }}>
      <Stack spacing={0.75}>
        <Stack direction="row" justifyContent="space-between" spacing={2}>
          <Typography color="text.secondary">{t('business.boosts.detail.package', 'Package')}</Typography>
          <Typography>{pkgName}</Typography>
        </Stack>
        <Stack direction="row" justifyContent="space-between" spacing={2}>
          <Typography color="text.secondary">{t('business.boosts.detail.area', 'Area')}</Typography>
          <Typography textAlign="right">{boostIsCityTarget(boost) ? t('business.boosts.detail.cityValue', 'Whole city · {{city}}', { city: boost.target_city ?? '' }) : t('business.boosts.detail.areaValue', '{{km}} km around {{name}}', { km: boost.target_radius_km ?? 10, name: location?.name ?? '' })}</Typography>
        </Stack>
      </Stack>
    </Paper>
  );
  const paidLabel = t('business.boosts.detail.paid', 'Paid · {{amount}}', { amount: money(boost.total_amount) });

  let body: React.ReactNode;
  let actions: React.ReactNode = null;

  if (stage === 'draft' || stage === 'awaiting_payment') {
    const canRetry = boostCanRetryPayment(boost);
    body = (
      <>
        {header(
          stage === 'draft' ? t('business.boosts.stage.draft', 'Draft') : t('business.boosts.detail.awaitingTitle', 'Waiting for your payment'),
          stage === 'draft'
            ? t('business.boosts.list.draftHint', 'Not paid yet. Tap to continue.')
            : t('business.boosts.detail.awaitingBody', 'Approve the payment on your phone or finish the card payment. This page updates when it’s received.')
        )}
        {facts}
        <BoostYourAdSection
          products={products}
          businessName={businessName}
          showMetaLink={boostHasMetaAd(stage)}
          loadMetaPreview={async () => (api ? api.adPreview(boost.id) : { available: false, preview_url: null })}
        />
        {stage === 'awaiting_payment' && !canRetry ? (
          <Typography variant="body2" color="text.secondary" textAlign="center">
            {t('business.boosts.detail.retryHint', 'You can try another payment 30 minutes after the last attempt.')}
          </Typography>
        ) : null}
      </>
    );
    const showPay = canPromote && (stage === 'draft' || canRetry);
    actions =
      showPay || boostCanCancel(boost.status) ? (
        <>
          {showPay ? (
            <Button variant="contained" data-testid="boost-pay-again" disabled={cancelling} onClick={() => navigate(boostScopedPath('/business/boosts/new', forBusinessId, { boost: boost.id, step: 'pay' }))}>
              {stage === 'draft' ? t('business.boosts.create.continue', 'Continue') : t('business.boosts.detail.payAgain', 'Pay again')}
            </Button>
          ) : null}
          {boostCanCancel(boost.status) ? (
            <Button color="error" data-testid="boost-cancel" disabled={cancelling || busy} onClick={() => setConfirmCancel(true)}>
              {cancelling ? <CircularProgress size={22} color="inherit" /> : t('business.boosts.cancel.action', 'Cancel boost')}
            </Button>
          ) : null}
        </>
      ) : null;
  } else if (stage === 'rendasua_review' || stage === 'meta_review') {
    body = (
      <>
        {stage === 'rendasua_review'
          ? header(t('business.boosts.detail.paymentReceived', 'Payment received'), t('business.boosts.detail.rendasuaReviewBody', 'We’re checking your ad before it goes to Facebook. Usually within 24 hours.'))
          : header(t('business.boosts.detail.approved', 'Approved by Rendasua'), t('business.boosts.detail.metaReviewBody', 'Facebook is reviewing your ad. We’ll let you know when it goes live.'))}
        <Paper variant="outlined" sx={{ p: 2, borderRadius: 3 }}><BoostTimeline stage={stage} paidLabel={paidLabel} /></Paper>
        {facts}
        <BoostYourAdSection
          products={products}
          businessName={businessName}
          showMetaLink={boostHasMetaAd(stage)}
          loadMetaPreview={async () => (api ? api.adPreview(boost.id) : { available: false, preview_url: null })}
        />
      </>
    );
    if (stage === 'meta_review' && boostCanPause(boost)) {
      actions = (
        <Button variant="outlined" data-testid="boost-pause" disabled={busy} onClick={() => setConfirmPause(true)}>
          {busy ? <CircularProgress size={22} /> : t('business.boosts.pause.action', 'Pause boost')}
        </Button>
      );
    }
  } else if (stage === 'rejected') {
    const auto = boostAutoRefundDate(boost.rejected_at);
    body = (
      <>
        {header(t('business.boosts.rejected.title', 'Your ad couldn’t be approved'))}
        {boost.rejection_reason ? (
          <Alert severity="error" icon={false} data-testid="boost-rejection-reason">
            <Typography variant="caption" fontWeight={600} display="block">{t('business.boosts.rejected.reason', 'Reason')}</Typography>
            {boost.rejection_reason}
          </Alert>
        ) : null}
        <Paper variant="outlined" sx={{ p: 2, borderRadius: 3 }}>
          <Typography fontWeight={600}>{t('business.boosts.rejected.refundTitle', 'Full refund: {{amount}}', { amount: money(boost.total_amount) })}</Typography>
          <Typography variant="body2" color="text.secondary">
            {t('business.boosts.rejected.refundBody', 'Goes to your Rendasua wallet. If you don’t fix the ad, it’s refunded automatically on {{date}}.', {
              date: auto ? auto.toLocaleDateString(lang, { day: 'numeric', month: 'long' }) : '',
            })}
          </Typography>
        </Paper>
        <BoostYourAdSection
          products={products}
          businessName={businessName}
          showMetaLink={boostHasMetaAd(stage)}
          loadMetaPreview={async () => (api ? api.adPreview(boost.id) : { available: false, preview_url: null })}
        />
      </>
    );
    actions = (
      <>
{canPromote ? (
        <Button variant="contained" data-testid="boost-fix" disabled={busy} onClick={() => navigate(boostScopedPath('/business/boosts/new', forBusinessId, { boost: boost.id, mode: 'fix' }))}>
          {t('business.boosts.rejected.fix', 'Fix and resubmit')}
        </Button>
) : null}
        <Button variant="text" data-testid="boost-refund-now" disabled={busy} onClick={() => setConfirmRefund(true)}>
          {t('business.boosts.rejected.refundNow', 'Refund now')}
        </Button>
      </>
    );
  } else if (stage === 'cancelled') {
    body = header(t('business.boosts.stage.cancelled', 'Cancelled'), t('business.boosts.cancelled.body', 'This boost was cancelled.'));
  } else {
    const stats = statsQ.data;
    const totals = stats?.totals ?? {};
    const daily = stats?.daily ?? [];
    const updated = stats?.boost.updated_at ?? boost.meta_last_synced_at;
    const n = (v: unknown) => Math.round(num(v)).toLocaleString(lang);
    const offersChoice = boostOffersUnspentChoice(boost) && !done;
    const startLabel = formatBoostStartDate(boost.activated_at ?? boost.starts_at, lang);
    const storeName = (location?.name || businessName || '').trim();
    const heroMeta = [
      storeName,
      startLabel ? t('business.boosts.stats.startedOn', 'Started {{date}}', { date: startLabel }) : '',
    ]
      .filter(Boolean)
      .join(' · ');
    body = (
      <>
        <BoostStatsHero
          stage={stage}
          title={
            stage === 'live'
              ? t('business.boosts.stats.title', 'Boost stats')
              : stage === 'paused'
                ? t('business.boosts.paused.title', 'Boost paused')
                : stage === 'refunded'
                  ? t('business.boosts.stage.refunded', 'Refunded')
                  : t('business.boosts.completed.endedTitle', 'Your boost has ended')
          }
          subtitle={
            stage === 'paused'
              ? t('business.boosts.paused.body', 'Your ad is paused and not spending. Resume it anytime while budget remains.')
              : stage === 'refunded'
                ? t('business.boosts.refunded.body', '{{amount}} went to your Rendasua wallet.', { amount: money(boost.refund_amount ?? 0) })
                : pkgName
          }
          meta={heroMeta}
        />
        {offersChoice ? (
          <>
            <Paper variant="outlined" data-testid="boost-unspent" sx={{ p: 2, borderRadius: 3, bgcolor: BOOST_ACCENT.tint, borderColor: BOOST_ACCENT.main }}>
              <Typography variant="caption" sx={{ color: BOOST_ACCENT.text }}>{t('business.boosts.completed.unspent', 'Unspent ad budget')}</Typography>
              <Typography variant="h5" component="p" fontWeight={700}>{money(unspent)}</Typography>
            </Paper>
            <Typography fontWeight={600}>{t('business.boosts.completed.question', 'What would you like to do?')}</Typography>
            {canPromote ? (<BoostChoiceCard testId="boost-unspent-extend" selected={choice === 'extend'} title={t('business.boosts.completed.extend', 'Extend my boost')} hint={t('business.boosts.completed.extendHint', 'Keep running with the {{amount}} left', { amount: money(unspent) })} onSelect={() => setChoice('extend')} />) : null}
            <BoostChoiceCard testId="boost-unspent-wallet" selected={unspentChoice === 'wallet'} title={t('business.boosts.completed.wallet', 'Refund to my wallet')} hint={t('business.boosts.completed.walletHint', '{{amount}} to your Rendasua wallet.', { amount: money(unspent) })} onSelect={() => setChoice('wallet')} />
          </>
        ) : null}
        {statsQ.loading && !statsQ.data ? (
          <BoostStatsSkeleton />
        ) : (
          <>
            <BoostStoreViewsCard appViews={num(statsQ.data?.store_app_views_since_start)} totalViews={num(statsQ.data?.store_views_since_start)} language={lang} />
            <BoostTopViewedItemsCard items={statsQ.data?.top_viewed_items} language={lang} />
            <Stack direction="row" spacing={1.25}>
              <BoostKpiCard testId="boost-stat-reach" icon="reach" value={n(totals.reach)} label={t('business.boosts.stats.reach', 'Reach')} />
              <BoostKpiCard icon="impressions" value={n(totals.impressions)} label={t('business.boosts.stats.impressions', 'Impressions')} />
            </Stack>
            <Stack direction="row" spacing={1.25}>
              <BoostKpiCard icon="clicks" value={n(totals.clicks)} label={t('business.boosts.stats.clicks', 'Clicks')} />
              <BoostKpiCard icon="ctr" value={num(totals.ctr).toLocaleString(lang, { maximumFractionDigits: 1 }) + (lang.startsWith('fr') ? ' %' : '%')} label={t('business.boosts.stats.ctr', 'CTR')} />
            </Stack>
            <BoostBudgetCard
              spent={boostBudgetParts(boost.ad_budget_amount, boost.currency, spentPct).spent}
              budget={num(boost.ad_budget_amount)}
              remaining={boostBudgetParts(boost.ad_budget_amount, boost.currency, spentPct).remaining}
              percent={boostBudgetParts(boost.ad_budget_amount, boost.currency, spentPct).percent}
              money={money}
              language={lang}
              running={stage === 'live' || stage === 'paused'}
            />
            {daily.length > 0 || (statsQ.data?.store_views_daily?.length ?? 0) > 0 ? (
              <Paper variant="outlined" sx={{ p: 2, borderRadius: 3 }}>
                <BoostDailyBars
                  daily={daily}
                  language={lang}
                  storeViewsDaily={statsQ.data?.store_views_daily}
                  startIso={boost.activated_at ?? boost.starts_at}
                  durationDays={boost.duration_days}
                  endIso={boost.completed_at}
                />
              </Paper>
            ) : (
              <Typography color="text.secondary" textAlign="center">{t('business.boosts.stats.noData', 'Numbers appear a few hours after your ad goes live.')}</Typography>
            )}
            <BoostSyncNote
              text={
                updated
                  ? t('business.boosts.stats.updated', 'Updated every 2 hours · last update {{time}}', { time: new Date(updated).toLocaleString(lang, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) })
                  : t('business.boosts.stats.updatedNever', 'Updated every 2 hours')
              }
            />
          </>
        )}
        <BoostYourAdSection
          products={products}
          businessName={businessName}
          showMetaLink={boostHasMetaAd(stage)}
          loadMetaPreview={async () => (api ? api.adPreview(boost.id) : { available: false, preview_url: null })}
        />
      </>
    );
    if (offersChoice) {
      actions = (
        <Button
          variant="contained"
          data-testid="boost-unspent-confirm"
          disabled={busy || !api}
          onClick={() =>
            void act(async () => {
              if (!api) return '';
              const res = await api.unspent(boost.id, unspentChoice);
              return unspentChoice === 'wallet'
                ? t('business.boosts.completed.refundedDone', '{{amount}} refunded to your wallet.', { amount: money(res?.refunded ?? unspent) })
                : t('business.boosts.completed.extendedDone', 'Your boost is running again.');
            })
          }
        >
          {t('business.boosts.completed.confirm', 'Confirm')}
        </Button>
      );
    } else if (boostCanPause(boost)) {
      actions = (
        <Button variant="outlined" data-testid="boost-pause" disabled={busy || !api} onClick={() => setConfirmPause(true)}>
          {busy ? <CircularProgress size={22} /> : t('business.boosts.pause.action', 'Pause boost')}
        </Button>
      );
    } else if (canPromote && boostCanResume(boost)) {
      actions = (
        <Button
          variant="contained"
          data-testid="boost-resume"
          disabled={busy || !api}
          onClick={() =>
            void act(async () => {
              if (!api) return '';
              await api.resume(boost.id, forBusinessId);
              return t('business.boosts.resume.done', 'Boost resumed.');
            })
          }
        >
          {busy ? <CircularProgress size={22} color="inherit" /> : t('business.boosts.resume.action', 'Resume boost')}
        </Button>
      );
    }
  }

  return (
    <Container maxWidth="sm" sx={{ mt: 3, mb: 4 }}>
      <SEOHead title={t('business.boosts.nav.detail', 'Your boost')} description={t('business.boosts.home.body', 'Show your store to more people nearby on Facebook.')} />
      {back}
      <Stack spacing={2}>
        {onBehalf ? <BoostOnBehalfBanner businessName={(target.data?.name || '').trim()} /> : null}
        {scopeKnown && !canPromote && (eligibility || eligibilityQ.error) &&
        (stage === 'draft' || stage === 'awaiting_payment' || stage === 'rejected' || stage === 'paused' || boostOffersUnspentChoice(boost)) ? (
        <BoostUnavailable
          eligibility={eligibility}
          onBehalf={onBehalf}
          showHistory
          showBack={false}
          onRetry={() => void reload({ force: true })}
        />
      ) : null}
        {body}
        {done ? <Alert severity="success" data-testid="boost-done">{done}</Alert> : null}
        {error ? <Alert severity="error" data-testid="boost-error">{error}</Alert> : null}
        {actions ? <Stack spacing={1}>{actions}</Stack> : null}
      </Stack>
      <Dialog open={confirmCancel} onClose={() => setConfirmCancel(false)} data-testid="boost-cancel-dialog">
        <DialogTitle>{t('business.boosts.cancel.action', 'Cancel boost')}</DialogTitle>
        <DialogContent>
          <Typography>
            {t('business.boosts.cancel.confirm', "Cancel this boost? You haven't been charged.")}
            {boostCancelNeedsMomoNote(boost)
              ? ' ' +
                t(
                  'business.boosts.cancel.momoNote',
                  'If you already approved the Mobile Money payment, it will be credited to your Rendasua wallet.'
                )
              : ''}
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmCancel(false)}>{t('business.boosts.cancel.keep', 'Keep boost')}</Button>
          <Button color="error" variant="contained" data-testid="boost-cancel-confirm" onClick={() => void doCancel()}>
            {t('business.boosts.cancel.action', 'Cancel boost')}
          </Button>
        </DialogActions>
      </Dialog>
      <Dialog open={confirmPause} onClose={() => setConfirmPause(false)}>
        <DialogTitle>{t('business.boosts.pause.title', 'Pause this boost?')}</DialogTitle>
        <DialogContent>
          <Typography>
            {t(
              'business.boosts.pause.confirm',
              'Your ad will stop showing and stop spending on Facebook. You can resume it anytime while budget remains.'
            )}
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmPause(false)}>{t('business.boosts.pause.keep', 'Keep running')}</Button>
          <Button
            variant="contained"
            data-testid="boost-pause-confirm"
            onClick={() => {
              setConfirmPause(false);
              void act(async () => {
                if (!api) return '';
                await api.pause(boost.id, forBusinessId);
                return t('business.boosts.pause.done', 'Boost paused.');
              });
            }}
          >
            {t('business.boosts.pause.action', 'Pause boost')}
          </Button>
        </DialogActions>
      </Dialog>
      <Dialog open={confirmRefund} onClose={() => setConfirmRefund(false)}>
        <DialogTitle>{t('business.boosts.rejected.refundNow', 'Refund now')}</DialogTitle>
        <DialogContent>
          <Typography>{t('business.boosts.rejected.confirmRefund', 'Refund {{amount}} to your wallet? This boost will end.', { amount: money(boost.total_amount) })}</Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmRefund(false)}>{t('business.boosts.create.preview.cancel', 'Cancel')}</Button>
          <Button
            variant="contained"
            data-testid="boost-refund-confirm"
            onClick={() => {
              setConfirmRefund(false);
              void act(async () => {
                if (!api) return '';
                await api.refund(boost.id);
                return t('business.boosts.refunded.body', '{{amount}} went to your Rendasua wallet.', { amount: money(boost.total_amount) });
              });
            }}
          >
            {t('business.boosts.rejected.refundNow', 'Refund now')}
          </Button>
        </DialogActions>
      </Dialog>
    </Container>
  );
};

export default BusinessBoostDetailPage;

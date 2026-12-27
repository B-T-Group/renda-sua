import React, { useCallback, useMemo, useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';
import { ActivityIndicator, Button, Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useFocusEffect, useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../contexts/ThemeContext';
import { fontFamily } from '../../theme/fonts';
import { useProfileMe } from '../../hooks/useProfileMe';
import type { BusinessRootStackParamList } from '../../navigation/types';
import { businessBoostsApi } from '../../services/businessBoostsApi';
import {
  boostTargetLocations,
  invalidateBoost,
  storeBoostEligibility,
  useBoost,
  useBoostEligibility,
  useBoostCatalogPreview,
  useBoostLocations,
  useBoostPackages,
  useBoostStats,
  useBoostTarget,
} from '../../hooks/business/useBusinessBoosts';
import {
  BoostBudgetCard,
  BoostKpiCard,
  BoostOnBehalfBanner,
  BoostStatsHero,
  BoostStatsSkeleton,
  BoostStoreViewsCard,
  BoostTopViewedItemsCard,
  BoostSyncNote,
  BoostChoiceCard,
  BoostDailyBars,
  BoostStatusPill,
  BoostTimeline,
  BoostYourAdSection,
} from '../../components/business/boosts/BoostParts';
import { BoostCancelDialog } from '../../components/business/boosts/BoostCancelDialog';
import { BoostUnavailable } from '../../components/business/boosts/BoostUnavailable';
import { eligibilityFromBoostError } from '../../utils/boostEligibility';
import { boostErrorStatus } from '../../utils/boostPayment';
import { boostBudgetParts, formatBoostStartDate } from '../../utils/boostStatsView';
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
  boostOffersUnspentChoice,
  boostSpentPercent,
  boostStage,
  boostUnspentAmount,
  formatBoostMoney,
} from '../../utils/businessBoosts';
import { boostPackageName } from './BusinessBoostsScreen';

type Route = RouteProp<BusinessRootStackParamList, 'BusinessBoostDetail'>;
type Nav = NativeStackNavigationProp<BusinessRootStackParamList>;

function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

/** One boost: where it is (review, live, done, rejected), its stats once it ran, and what to do next. */
export default function BusinessBoostDetailScreen() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { colors, spacing, borderRadius } = useTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<Nav>();
  const { boostId, cancelled: justCancelled, businessId: routeBusinessId, businessName: routeBusinessName } = useRoute<Route>().params;
  const { me, loading: meLoading } = useProfileMe();
  const boostQ = useBoost(boostId, true);
  const boost = boostQ.data;
  // Superuser acting for another business: from the route, or (no route scope) when the boost
  // belongs to a business that is not the caller's own. Unknown until the boost loads.
  // Without a route scope, wait for the profile so the caller's own business is known.
  const scopeKnown = !!routeBusinessId || (!!boost && !meLoading);
  const forBusinessId = scopeKnown ? boostOnBehalfBusinessId(routeBusinessId, boost?.business_id, me?.business?.id) : null;
  const onBehalf = !!forBusinessId;
  const scopeParams = forBusinessId ? { businessId: forBusinessId, businessName: routeBusinessName } : {};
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
  const [cancelling, setCancelling] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const reload = boostQ.reload;

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload])
  );

  if (!boost) {
    return (
      <View style={[styles.center, { backgroundColor: colors.pageBackground }]}>
        {boostQ.error ? <Text style={{ color: colors.error.main }}>{t('business.boosts.error', 'Something went wrong. Please try again.')}</Text> : <ActivityIndicator />}
      </View>
    );
  }

  const money = (v: unknown) => formatBoostMoney(num(v), boost.currency, lang);
  const location = (onBehalf ? targetRows : ownLocations.data ?? []).find((l) => l.id === boost.business_location_id);
  const pkgName = boostPackageName(boost, packages.data, lang, t('business.boosts.list.daysName', '{{count}} days', { count: boost.duration_days }));
  const products = previewQ.data?.products ?? [];
  const businessName = (onBehalf ? target.data?.name || location?.name || '' : me?.business?.name || location?.name || '').trim();
  const spentPct = boostSpentPercent(boost.meta_spend_to_date_cad, boost.meta_spend_cad);
  const unspent = boostUnspentAmount({
    adBudget: boost.ad_budget_amount,
    currency: boost.currency,
    metaBudgetCad: boost.meta_spend_cad,
    metaSpentCad: boost.meta_spend_to_date_cad,
  });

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
      setError(e instanceof Error && e.message ? e.message : t('business.boosts.error', 'Something went wrong. Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  const doCancel = async () => {
    setCancelling(true);
    setError(null);
    setDone(null);
    try {
      await businessBoostsApi.cancel(boost.id);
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
        setError(e instanceof Error && e.message ? e.message : t('business.boosts.error', 'Something went wrong. Please try again.'));
      }
      // 400: already paid (or no longer cancellable); the reload above shows the boost's current state.
    } finally {
      setCancelling(false);
    }
  };

  const confirmCancel = () => {
    setCancelOpen(true);
  };

  const refundNow = () => {
    const amount = money(boost.total_amount);
    Alert.alert(
      t('business.boosts.rejected.refundNow', 'Refund now'),
      t('business.boosts.rejected.confirmRefund', 'Refund {{amount}} to your wallet? This boost will end.', { amount }),
      [
        { text: t('business.boosts.create.preview.cancel', 'Cancel'), style: 'cancel' },
        {
          text: t('business.boosts.rejected.refundNow', 'Refund now'),
          onPress: () =>
            void act(async () => {
              await businessBoostsApi.refund(boost.id);
              return t('business.boosts.refunded.body', '{{amount}} went to your Rendasua wallet.', { amount });
            }),
        },
      ]
    );
  };

  const confirmPause = () => {
    Alert.alert(
      t('business.boosts.pause.title', 'Pause this boost?'),
      t(
        'business.boosts.pause.confirm',
        'Your ad will stop showing and stop spending on Facebook. You can resume it anytime while budget remains.'
      ),
      [
        { text: t('business.boosts.pause.keep', 'Keep running'), style: 'cancel' },
        {
          text: t('business.boosts.pause.action', 'Pause boost'),
          onPress: () =>
            void act(async () => {
              await businessBoostsApi.pause(boost.id, forBusinessId);
              return t('business.boosts.pause.done', 'Boost paused.');
            }),
        },
      ]
    );
  };

  const resumeBoost = () =>
    void act(async () => {
      await businessBoostsApi.resume(boost.id, forBusinessId);
      return t('business.boosts.resume.done', 'Boost resumed.');
    });

  const settle = () =>
    void act(async () => {
      const res = await businessBoostsApi.unspent(boost.id, unspentChoice);
      return unspentChoice === 'wallet'
        ? t('business.boosts.completed.refundedDone', '{{amount}} refunded to your wallet.', { amount: money(res?.refunded ?? unspent) })
        : t('business.boosts.completed.extendedDone', 'Your boost is running again.');
    });

  const header = (title: string, body?: string, label?: string) => (
    <View style={styles.head}>
      <BoostStatusPill stage={stage} label={label} />
      <Text style={[styles.h1, { color: colors.text.primary }]}>{title}</Text>
      {body ? <Text style={{ color: colors.text.secondary, textAlign: 'center' }}>{body}</Text> : null}
    </View>
  );
  const card = (children: React.ReactNode, testID?: string, extra?: object) => (
    <View testID={testID} style={[styles.card, { borderColor: colors.divider, backgroundColor: colors.surface, borderRadius: borderRadius.lg }, extra]}>
      {children}
    </View>
  );
  const facts = card(
    <>
      <View style={styles.between}>
        <Text style={{ color: colors.text.secondary }}>{t('business.boosts.detail.package', 'Package')}</Text>
        <Text style={{ color: colors.text.primary }}>{pkgName}</Text>
      </View>
      <View style={styles.between}>
        <Text style={{ color: colors.text.secondary }}>{t('business.boosts.detail.area', 'Area')}</Text>
        <Text style={{ color: colors.text.primary, flexShrink: 1, textAlign: 'right' }}>
          {boostIsCityTarget(boost)
            ? t('business.boosts.detail.cityValue', 'Whole city · {{city}}', { city: boost.target_city ?? '' })
            : t('business.boosts.detail.areaValue', '{{km}} km around {{name}}', { km: boost.target_radius_km ?? 10, name: location?.name ?? '' })}
        </Text>
      </View>
    </>
  );
  const paidLabel = t('business.boosts.detail.paid', 'Paid · {{amount}}', { amount: money(boost.total_amount) });

  let body: React.ReactNode;
  let footer: React.ReactNode = null;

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
          loadMetaPreview={() => businessBoostsApi.adPreview(boost.id)}
        />
        {stage === 'awaiting_payment' && !canRetry ? (
          <Text style={{ color: colors.text.secondary, textAlign: 'center' }}>
            {t('business.boosts.detail.retryHint', 'You can try another payment 30 minutes after the last attempt.')}
          </Text>
        ) : null}
      </>
    );
    const showPay = canPromote && (stage === 'draft' || canRetry);
    footer =
      showPay || boostCanCancel(boost.status) ? (
        <>
          {showPay ? (
            <Button
              testID="boost-pay-again"
              mode="contained"
              buttonColor={colors.primary.main}
              disabled={cancelling}
              onPress={() => navigation.navigate('BusinessBoostCreate', { boostId: boost.id, step: 'pay', ...scopeParams })}
            >
              {stage === 'draft' ? t('business.boosts.create.continue', 'Continue') : t('business.boosts.detail.payAgain', 'Pay again')}
            </Button>
          ) : null}
          {boostCanCancel(boost.status) ? (
            <Button testID="boost-cancel" mode="text" textColor={colors.error.main} loading={cancelling} disabled={cancelling || busy} onPress={confirmCancel}>
              {t('business.boosts.cancel.action', 'Cancel boost')}
            </Button>
          ) : null}
        </>
      ) : null;
  } else if (stage === 'rendasua_review' || stage === 'meta_review') {
    body = (
      <>
        {stage === 'rendasua_review'
          ? header(
              t('business.boosts.detail.paymentReceived', 'Payment received'),
              t('business.boosts.detail.rendasuaReviewBody', 'We’re checking your ad before it goes to Facebook. Usually within 24 hours.')
            )
          : header(
              t('business.boosts.detail.approved', 'Approved by Rendasua'),
              t('business.boosts.detail.metaReviewBody', 'Facebook is reviewing your ad. We’ll let you know when it goes live.')
            )}
        {card(<BoostTimeline stage={stage} paidLabel={paidLabel} />)}
        {facts}
        <BoostYourAdSection
          products={products}
          businessName={businessName}
          showMetaLink={boostHasMetaAd(stage)}
          loadMetaPreview={() => businessBoostsApi.adPreview(boost.id)}
        />
      </>
    );
    if (stage === 'meta_review' && boostCanPause(boost)) {
      footer = (
        <Button testID="boost-pause" mode="outlined" textColor={colors.primary.main} loading={busy} disabled={busy} onPress={confirmPause}>
          {t('business.boosts.pause.action', 'Pause boost')}
        </Button>
      );
    }
  } else if (stage === 'rejected') {
    const auto = boostAutoRefundDate(boost.rejected_at);
    body = (
      <>
        {header(t('business.boosts.rejected.title', 'Your ad couldn’t be approved'))}
        {boost.rejection_reason
          ? card(
              <>
                <Text style={{ color: colors.error.main, fontFamily: fontFamily.semibold, fontSize: 12 }}>{t('business.boosts.rejected.reason', 'Reason')}</Text>
                <Text style={{ color: colors.text.primary }}>{boost.rejection_reason}</Text>
              </>,
              'boost-rejection-reason',
              { backgroundColor: colors.errorTint, borderColor: colors.errorTint }
            )
          : null}
        {card(
          <>
            <Text style={{ color: colors.text.primary, fontFamily: fontFamily.semibold }}>
              {t('business.boosts.rejected.refundTitle', 'Full refund: {{amount}}', { amount: money(boost.total_amount) })}
            </Text>
            <Text style={{ color: colors.text.secondary, fontSize: 13 }}>
              {t('business.boosts.rejected.refundBody', 'Goes to your Rendasua wallet. If you don’t fix the ad, it’s refunded automatically on {{date}}.', {
                date: auto ? auto.toLocaleDateString(lang, { day: 'numeric', month: 'long' }) : '',
              })}
            </Text>
          </>
        )}
        <BoostYourAdSection
          products={products}
          businessName={businessName}
          showMetaLink={boostHasMetaAd(stage)}
          loadMetaPreview={() => businessBoostsApi.adPreview(boost.id)}
        />
      </>
    );
    footer = (
      <>
{canPromote ? (
        <Button testID="boost-fix" mode="contained" buttonColor={colors.primary.main} disabled={busy} onPress={() => navigation.navigate('BusinessBoostCreate', { boostId: boost.id, mode: 'fix', ...scopeParams })}>
          {t('business.boosts.rejected.fix', 'Fix and resubmit')}
        </Button>
) : null}
        <Button testID="boost-refund-now" mode="text" disabled={busy} loading={busy} onPress={refundNow}>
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
    const offersChoice = boostOffersUnspentChoice(boost);
    const storeViewsDaily = stats?.store_views_daily ?? [];
    const appViews = num(stats?.store_app_views_since_start);
    const totalViews = num(stats?.store_views_since_start);
    const budget = boostBudgetParts(boost.ad_budget_amount, boost.currency, spentPct);
    const statsBlock = statsQ.loading && !stats ? (
      <BoostStatsSkeleton />
    ) : (
      <>
        <BoostStoreViewsCard appViews={appViews} totalViews={totalViews} language={lang} />
        <BoostTopViewedItemsCard items={stats?.top_viewed_items} language={lang} />
        <View style={styles.tiles}>
          <BoostKpiCard testID="boost-stat-reach" icon="account-multiple-outline" value={n(totals.reach)} label={t('business.boosts.stats.reach', 'Reach')} />
          <BoostKpiCard icon="eye-outline" value={n(totals.impressions)} label={t('business.boosts.stats.impressions', 'Impressions')} />
        </View>
        <View style={styles.tiles}>
          <BoostKpiCard icon="cursor-default-click-outline" value={n(totals.clicks)} label={t('business.boosts.stats.clicks', 'Clicks')} />
          <BoostKpiCard icon="percent-outline" value={num(totals.ctr).toLocaleString(lang, { maximumFractionDigits: 1 }) + (lang.startsWith('fr') ? ' %' : '%')} label={t('business.boosts.stats.ctr', 'CTR')} />
        </View>
        <BoostBudgetCard
          spent={budget.spent}
          budget={budget.budget}
          remaining={budget.remaining}
          percent={budget.percent}
          money={money}
          language={lang}
          running={stage === 'live' || stage === 'paused'}
        />
        {daily.length > 0 || storeViewsDaily.length > 0
          ? card(
              <BoostDailyBars
                daily={daily}
                language={lang}
                storeViewsDaily={storeViewsDaily}
                startIso={boost.activated_at ?? boost.starts_at}
                durationDays={boost.duration_days}
                endIso={boost.completed_at}
              />
            )
          : (
              <Text style={{ color: colors.text.secondary, textAlign: 'center' }}>
                {t('business.boosts.stats.noData', 'Numbers appear a few hours after your ad goes live.')}
              </Text>
            )}
        <BoostSyncNote
          text={
            updated
              ? t('business.boosts.stats.updated', 'Updated every 2 hours · last update {{time}}', {
                  time: new Date(updated).toLocaleString(lang, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }),
                })
              : t('business.boosts.stats.updatedNever', 'Updated every 2 hours')
          }
        />
      </>
    );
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
        {offersChoice && !done
          ? (
              <>
                {card(
                  <>
                    <Text style={{ color: colors.accent.text, fontSize: 12 }}>{t('business.boosts.completed.unspent', 'Unspent ad budget')}</Text>
                    <Text style={{ color: colors.text.primary, fontFamily: fontFamily.bold, fontSize: 20 }}>{money(unspent)}</Text>
                  </>,
                  'boost-unspent',
                  { backgroundColor: colors.accent.tint, borderColor: colors.accent.main }
                )}
                <Text style={{ color: colors.text.primary, fontFamily: fontFamily.semibold }}>
                  {t('business.boosts.completed.question', 'What would you like to do?')}
                </Text>
                {canPromote ? (
                <BoostChoiceCard
                  testID="boost-unspent-extend"
                  selected={choice === 'extend'}
                  title={t('business.boosts.completed.extend', 'Extend my boost')}
                  hint={t('business.boosts.completed.extendHint', 'Keep running with the {{amount}} left', { amount: money(unspent) })}
                  onPress={() => setChoice('extend')}
                />
                ) : null}
                <BoostChoiceCard
                  testID="boost-unspent-wallet"
                  selected={unspentChoice === 'wallet'}
                  title={t('business.boosts.completed.wallet', 'Refund to my wallet')}
                  hint={t('business.boosts.completed.walletHint', '{{amount}} to your Rendasua wallet.', { amount: money(unspent) })}
                  onPress={() => setChoice('wallet')}
                />
              </>
            )
          : null}
        {statsBlock}
        <BoostYourAdSection
          products={products}
          businessName={businessName}
          showMetaLink={boostHasMetaAd(stage)}
          loadMetaPreview={() => businessBoostsApi.adPreview(boost.id)}
        />
      </>
    );
    if (offersChoice && !done) {
      footer = (
        <Button testID="boost-unspent-confirm" mode="contained" buttonColor={colors.primary.main} loading={busy} disabled={busy} onPress={settle}>
          {t('business.boosts.completed.confirm', 'Confirm')}
        </Button>
      );
    } else if (boostCanPause(boost)) {
      footer = (
        <Button testID="boost-pause" mode="outlined" textColor={colors.primary.main} loading={busy} disabled={busy} onPress={confirmPause}>
          {t('business.boosts.pause.action', 'Pause boost')}
        </Button>
      );
    } else if (canPromote && boostCanResume(boost)) {
      footer = (
        <Button testID="boost-resume" mode="contained" buttonColor={colors.primary.main} loading={busy} disabled={busy} onPress={resumeBoost}>
          {t('business.boosts.resume.action', 'Resume boost')}
        </Button>
      );
    }
  }

  return (
    <View style={[styles.flex, { backgroundColor: colors.pageBackground }]}>
      <ScrollView contentContainerStyle={{ padding: spacing.md, gap: spacing.sm, paddingBottom: spacing.xl }}>
        {onBehalf ? <BoostOnBehalfBanner businessName={(target.data?.name || routeBusinessName || '').trim()} /> : null}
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
        {done ? <Text testID="boost-done" style={{ color: colors.success.main, textAlign: 'center' }}>{done}</Text> : null}
        {error ? <Text testID="boost-error" style={{ color: colors.error.main, textAlign: 'center' }}>{error}</Text> : null}
      </ScrollView>
      {footer ? (
        <View style={[styles.footer, { borderTopColor: colors.divider, backgroundColor: colors.surface, paddingBottom: Math.max(insets.bottom, spacing.sm) }]}>
          {footer}
        </View>
      ) : null}
      <BoostCancelDialog
        visible={cancelOpen}
        title={t('business.boosts.cancel.action', 'Cancel boost')}
        message={
          t('business.boosts.cancel.confirm', "Cancel this boost? You haven't been charged.") +
          (boost && boostCancelNeedsMomoNote(boost)
            ? ' ' +
              t(
                'business.boosts.cancel.momoNote',
                'If you already approved the Mobile Money payment, it will be credited to your Rendasua wallet.'
              )
            : '')
        }
        keepLabel={t('business.boosts.cancel.keep', 'Keep boost')}
        confirmLabel={t('business.boosts.cancel.action', 'Cancel boost')}
        busy={cancelling}
        onKeep={() => setCancelOpen(false)}
        onConfirm={() => {
          setCancelOpen(false);
          void doCancel();
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  head: { alignItems: 'center', gap: 6, paddingVertical: 6 },
  h1: { fontFamily: fontFamily.display, fontSize: 19, textAlign: 'center' },
  card: { borderWidth: 1, padding: 14, gap: 6 },
  between: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  tiles: { flexDirection: 'row', gap: 8 },
  small: { fontSize: 12 },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: 16, paddingTop: 10, gap: 2 },
});

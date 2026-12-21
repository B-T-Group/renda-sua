import React, { useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, View, type DimensionValue } from 'react-native';
import { Button, Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import Svg, { Circle, Line, Text as SvgText } from 'react-native-svg';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { SkeletonBone } from '../../common/SkeletonBone';
import {
  buildBoostChartSlots,
  formatBoostChartDay,
  type BoostChartMetric as BoostChartMetricType,
} from '../../../utils/boostStatsView';
import { useTheme } from '../../../contexts/ThemeContext';
import { fontFamily } from '../../../theme/fonts';
import type { BoostAdPreviewLink, BoostDailyStat, BoostPreviewProduct, BoostTopViewedItem } from '../../../services/businessBoostsApi';
import { isSafeMetaPreviewUrl } from '../../../utils/metaAdPreview';
import { BoostMetaAdPreviewModal } from './BoostMetaAdPreviewModal';
import {
  BOOST_TIMELINE,
  boostTimelineState,
  formatBoostMoney,
  type BoostStage,
} from '../../../utils/businessBoosts';

/** Small building blocks of the boost screens (business app). */

export function useBoostStageCopy() {
  const { t } = useTranslation();
  return (stage: BoostStage): string => {
    switch (stage) {
      case 'awaiting_payment':
        return t('business.boosts.stage.awaiting_payment', 'Waiting for payment');
      case 'rendasua_review':
        return t('business.boosts.stage.rendasua_review', 'Rendasua review');
      case 'meta_review':
        return t('business.boosts.stage.meta_review', 'Meta review');
      case 'live':
        return t('business.boosts.stage.live', 'Live');
      case 'paused':
        return t('business.boosts.stage.paused', 'Paused');
      case 'completed':
        return t('business.boosts.stage.completed', 'Completed');
      case 'rejected':
        return t('business.boosts.stage.rejected', 'Rejected');
      case 'refunded':
        return t('business.boosts.stage.refunded', 'Refunded');
      case 'cancelled':
        return t('business.boosts.stage.cancelled', 'Cancelled');
      default:
        return t('business.boosts.stage.draft', 'Draft');
    }
  };
}

export function BoostStatusPill({ stage, label }: { stage: BoostStage; label?: string }) {
  const { colors } = useTheme();
  const copy = useBoostStageCopy();
  const tone =
    stage === 'live'
      ? { bg: colors.successTint, fg: colors.success.dark }
      : stage === 'rejected'
        ? { bg: colors.errorTint, fg: colors.error.main }
        : stage === 'rendasua_review' || stage === 'meta_review' || stage === 'awaiting_payment'
          ? { bg: colors.primaryTint, fg: colors.primary.main }
          : stage === 'draft' || stage === 'paused'
            ? { bg: colors.accent.tint, fg: colors.accent.text }
            : { bg: colors.surfaceInput, fg: colors.text.secondary };
  return (
    <View testID={'boost-pill-' + stage} style={[styles.pill, { backgroundColor: tone.bg }]}>
      <Text style={[styles.pillText, { color: tone.fg }]} numberOfLines={1}>
        {label ?? copy(stage)}
      </Text>
    </View>
  );
}

/**
 * The price of a boost as the business (or a superuser boosting it) sees it: the total only.
 * The ad budget / Rendasua fee split is not shown here.
 */
export function BoostTotalRow({ total, currency }: { total: number | string; currency: string }) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  return (
    <View testID="boost-total" style={styles.priceRow}>
      <Text style={{ color: colors.text.primary, fontFamily: fontFamily.bold, fontSize: 16 }}>
        {t('business.boosts.price.total', 'Total')}
      </Text>
      <Text style={{ color: colors.text.primary, fontFamily: fontFamily.bold, fontSize: 16 }}>
        {formatBoostMoney(total, currency, i18n.language)}
      </Text>
    </View>
  );
}

/** Shown on the boost screens when a superuser boosts another business. */
export function BoostOnBehalfBanner({ businessName }: { businessName: string }) {
  const { t } = useTranslation();
  const { colors, borderRadius } = useTheme();
  return (
    <View
      testID="boost-on-behalf"
      accessibilityRole="text"
      style={[styles.onBehalf, { backgroundColor: colors.primaryTint, borderRadius: borderRadius.md }]}
    >
      <Text style={{ color: colors.primary.main, fontFamily: fontFamily.semibold }} numberOfLines={2}>
        {businessName
          ? t('business.boosts.onBehalf.banner', 'Boosting for {{business}}', { business: businessName })
          : t('business.boosts.onBehalf.bannerNoName', 'Boosting for another business')}
      </Text>
    </View>
  );
}

/**
 * How the catalog ad reads: a neutral card (not a copy of Facebook's UI) with the business's
 * products as a swipeable carousel. Meta picks which products to show and in what order.
 */
export function BoostCatalogAdPreview({ products, businessName }: { products: BoostPreviewProduct[]; businessName: string }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const first = products[0]?.name ?? '';
  return (
    <View testID="boost-ad-preview" style={[styles.ad, { borderColor: colors.divider, backgroundColor: colors.surface }]}>
      <View style={styles.adHead}>
        <View style={[styles.avatar, { backgroundColor: colors.primary.main }]}>
          <Text style={{ color: '#FFFFFF', fontFamily: fontFamily.bold }}>R</Text>
        </View>
        <View style={styles.flexShrink}>
          <Text style={{ color: colors.text.primary, fontFamily: fontFamily.semibold }} numberOfLines={1}>
            Rendasua
          </Text>
          <Text style={{ color: colors.text.secondary, fontSize: 11 }}>{t('business.boosts.ad.sponsored', 'Sponsored')}</Text>
        </View>
      </View>
      <Text style={[styles.adText, { color: colors.text.primary }]} numberOfLines={2}>
        {first ? first + ' · ' + businessName : businessName}
      </Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.carousel} testID="boost-ad-carousel">
        {products.map((p) => (
          <View key={p.inventory_id} style={[styles.catalogCard, { borderColor: colors.divider }]}>
            <Image source={{ uri: p.image_url }} style={styles.catalogImg} resizeMode="cover" accessibilityIgnoresInvertColors />
            <Text numberOfLines={1} style={[styles.carouselName, { color: colors.text.primary, fontFamily: fontFamily.semibold }]}>
              {p.name}
            </Text>
            <View style={[styles.catalogCta, { borderColor: colors.primary.main }]}>
              <Text style={{ color: colors.primary.main, fontFamily: fontFamily.semibold, fontSize: 12 }}>
                {t('business.boosts.ad.cta.ORDER_NOW', 'Order now')}
              </Text>
            </View>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

/** A simple circle around the store: the area the ad targets. */
export function BoostRadiusCircle({ km, label }: { km: number; label: string }) {
  const { colors } = useTheme();
  const r = 30 + Math.min(1, Math.log10(Math.max(1, km)) / Math.log10(40)) * 42;
  return (
    <View style={[styles.map, { backgroundColor: colors.surfaceInput }]} testID="boost-radius-circle">
      <Svg width="100%" height={170} viewBox="0 0 260 170">
        <Line x1="0" y1="40" x2="260" y2="22" stroke="#FFFFFF" strokeWidth={8} />
        <Line x1="34" y1="0" x2="72" y2="170" stroke="#FFFFFF" strokeWidth={6} />
        <Line x1="0" y1="124" x2="260" y2="142" stroke="#FFFFFF" strokeWidth={6} />
        <Line x1="190" y1="0" x2="170" y2="170" stroke="#FFFFFF" strokeWidth={5} />
        <Circle cx={130} cy={86} r={r} fill={colors.primary.main} fillOpacity={0.14} stroke={colors.primary.main} strokeWidth={2} />
        <Circle cx={130} cy={86} r={6} fill={colors.accent.main} stroke={colors.primary.main} strokeWidth={2} />
        <SvgText x={130} y={86 + r - 8} fontSize={12} fontWeight="700" fill={colors.primary.main} textAnchor="middle">
          {km + ' km'}
        </SvgText>
        <SvgText x={142} y={80} fontSize={11} fontWeight="600" fill={colors.text.primary}>
          {label}
        </SvgText>
      </Svg>
    </View>
  );
}

export function BoostTimeline({ stage, paidLabel }: { stage: BoostStage; paidLabel: string }) {
  const { colors } = useTheme();
  const copy = useBoostStageCopy();
  const rows: Array<{ key: string; label: string; state: 'done' | 'now' | 'todo' }> = [
    { key: 'paid', label: paidLabel, state: 'done' },
    ...BOOST_TIMELINE.map((s) => ({ key: s, label: copy(s), state: boostTimelineState(stage, s) })),
  ];
  return (
    <View testID="boost-timeline">
      {rows.map((row, i) => {
        const c = row.state === 'done' ? colors.success.main : row.state === 'now' ? colors.primary.main : colors.border;
        return (
          <View key={row.key} style={styles.tlRow}>
            <View style={styles.tlRail}>
              <View
                style={[
                  styles.tlDot,
                  { borderColor: c, backgroundColor: row.state === 'todo' ? colors.surface : c },
                ]}
              >
                {row.state === 'done' ? <Text style={styles.tlCheck}>✓</Text> : null}
              </View>
              {i < rows.length - 1 ? (
                <View style={[styles.tlLine, { backgroundColor: row.state === 'done' ? colors.success.main : colors.divider }]} />
              ) : null}
            </View>
            <Text
              style={{
                color: row.state === 'todo' ? colors.text.secondary : colors.text.primary,
                fontFamily: row.state === 'now' ? fontFamily.semibold : fontFamily.regular,
                paddingTop: 1,
              }}
            >
              {row.label}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

export function BoostProgress({ percent }: { percent: number }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.track, { backgroundColor: colors.surfaceInput }]}>
      <View style={[styles.fill, { width: ((Math.max(0, Math.min(100, percent)) + '%') as DimensionValue), backgroundColor: colors.primary.main }]} />
    </View>
  );
}

export function BoostStatTile({ value, label, testID }: { value: string; label: string; testID?: string }) {
  const { colors } = useTheme();
  return (
    <View testID={testID} style={[styles.tile, { backgroundColor: colors.surfaceInput }]}>
      <Text style={{ color: colors.text.primary, fontFamily: fontFamily.bold, fontSize: 18 }}>{value}</Text>
      <Text style={{ color: colors.text.secondary, fontSize: 12 }}>{label}</Text>
    </View>
  );
}

export function BoostChoiceCard({
  selected,
  title,
  hint,
  onPress,
  testID,
  children,
}: {
  selected: boolean;
  title: string;
  hint?: string;
  onPress: () => void;
  testID?: string;
  children?: React.ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[
        styles.choice,
        {
          borderColor: selected ? colors.primary.main : colors.divider,
          borderWidth: selected ? 2 : 1,
          backgroundColor: selected ? colors.primaryTint : colors.surface,
        },
      ]}
    >
      <View style={[styles.radio, { borderColor: selected ? colors.primary.main : colors.border }]}>
        {selected ? <View style={[styles.radioDot, { backgroundColor: colors.primary.main }]} /> : null}
      </View>
      <View style={styles.flexShrink}>
        <Text style={{ color: colors.text.primary, fontFamily: fontFamily.semibold }}>{title}</Text>
        {hint ? <Text style={{ color: colors.text.secondary, fontSize: 12, marginTop: 2 }}>{hint}</Text> : null}
        {children}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  yourAd: { gap: 8, marginTop: 4 },
  yourAdTitle: { fontFamily: fontFamily.display, fontSize: 16 },
  yourAdHint: { fontSize: 12 },
  yourAdButton: { alignSelf: 'flex-start' },
  onBehalf: { paddingHorizontal: 12, paddingVertical: 10 },
  flexShrink: { flex: 1, minWidth: 0 },
  pill: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3, alignSelf: 'flex-start' },
  pillText: { fontSize: 12, fontFamily: fontFamily.semibold },
  priceRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  ad: { borderWidth: 1, borderRadius: 14, overflow: 'hidden' },
  adHead: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10 },
  avatar: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  adText: { paddingHorizontal: 10, paddingBottom: 8, fontSize: 13, lineHeight: 18 },
  carousel: { gap: 8, paddingHorizontal: 10, paddingBottom: 10 },
  catalogCard: { width: 160, borderWidth: 1, borderRadius: 10, overflow: 'hidden' },
  catalogImg: { width: 160, height: 160 },
  carouselName: { paddingHorizontal: 8, paddingTop: 6, fontSize: 12 },
  catalogCta: { margin: 8, borderWidth: 1, borderRadius: 8, paddingVertical: 6, alignItems: 'center' },
  map: { borderRadius: 14, overflow: 'hidden' },
  tlRow: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  tlRail: { alignItems: 'center' },
  tlDot: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  tlCheck: { color: '#FFFFFF', fontSize: 11, lineHeight: 14 },
  tlLine: { width: 2, height: 18 },
  track: { height: 8, borderRadius: 999, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 999 },
  tile: { flex: 1, borderRadius: 12, paddingVertical: 10, paddingHorizontal: 12, minWidth: 0 },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 4, height: 110, paddingTop: 4 },
  barCol: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', gap: 3 },
  choice: { flexDirection: 'row', gap: 12, alignItems: 'flex-start', borderRadius: 14, padding: 14 },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  radioDot: { width: 10, height: 10, borderRadius: 5 },
});

export const BOOST_BAR_MAX_WIDTH = 32;

export type BoostChartMetric = BoostChartMetricType;

/** Status pill with a subtle live dot while the boost is running. */
export function BoostLiveStatusPill({ stage, label }: { stage: BoostStage; label?: string }) {
  const { colors } = useTheme();
  const copy = useBoostStageCopy();
  const live = stage === 'live';
  const tone =
    live
      ? { bg: colors.successTint, fg: colors.success.dark }
      : stage === 'paused'
        ? { bg: colors.accent.tint, fg: colors.accent.text }
        : { bg: colors.surfaceInput, fg: colors.text.secondary };
  return (
    <View testID={'boost-pill-' + stage} style={[statsStyles.pill, { backgroundColor: tone.bg }]}>
      {live ? <View testID="boost-live-dot" style={[statsStyles.liveDot, { backgroundColor: colors.success.main }]} /> : null}
      <Text style={[statsStyles.pillText, { color: tone.fg }]} numberOfLines={1}>
        {label ?? copy(stage)}
      </Text>
    </View>
  );
}

/** Tinted hero: status, title, package, store and start date. */
export function BoostStatsHero({
  stage,
  title,
  subtitle,
  meta,
}: {
  stage: BoostStage;
  title: string;
  subtitle?: string | null;
  meta?: string | null;
}) {
  const { colors } = useTheme();
  return (
    <View testID="boost-stats-hero" style={[statsStyles.hero, { backgroundColor: colors.primaryTint }]}>
      <BoostLiveStatusPill stage={stage} />
      <Text style={[statsStyles.heroTitle, { color: colors.text.primary }]}>{title}</Text>
      {subtitle ? (
        <Text style={[statsStyles.heroSub, { color: colors.text.primary }]} numberOfLines={2}>
          {subtitle}
        </Text>
      ) : null}
      {meta ? <Text style={[statsStyles.heroMeta, { color: colors.text.secondary }]}>{meta}</Text> : null}
    </View>
  );
}

/** Highlighted "store views in the app since the boost started" card. */
export function BoostStoreViewsCard({
  appViews,
  totalViews,
  language,
}: {
  appViews: number;
  totalViews: number;
  language: string;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const webViews = Math.max(0, totalViews - appViews);
  return (
    <View testID="boost-store-views" style={[statsStyles.storeCard, { backgroundColor: colors.surface, borderColor: colors.divider }]}>
      <View style={[statsStyles.iconChipLg, { backgroundColor: colors.primaryTint }]}>
        <MaterialCommunityIcons name="storefront-outline" size={26} color={colors.primary.main} />
      </View>
      <View style={statsStyles.flexShrink}>
        <Text style={[statsStyles.storeValue, { color: colors.text.primary }]}>
          {Math.round(appViews).toLocaleString(language)}
        </Text>
        <Text style={{ color: colors.text.primary, fontFamily: fontFamily.semibold }}>
          {t('business.boosts.stats.storeAppViews', 'Store views in the app')}
        </Text>
        <Text style={[statsStyles.small, { color: colors.text.secondary }]}>
          {t('business.boosts.stats.sinceStart', 'Since boost started')}
          {webViews > 0
            ? ' · ' +
              t('business.boosts.stats.totalOnRendasua', '{{count}} total on Rendasua', {
                count: Math.round(totalViews),
              })
            : ''}
        </Text>
      </View>
    </View>
  );
}

/** Items of the list that are worth showing: valid rows with views > 0, at most 5. */
export function visibleTopViewedItems(items: BoostTopViewedItem[] | null | undefined): BoostTopViewedItem[] {
  if (!Array.isArray(items)) return [];
  return items
    .filter((it) => it && typeof it.inventory_item_id === 'string' && Number(it.views_since_start) > 0)
    .slice(0, 5);
}

/**
 * "Most viewed items" since the boost started (rank, thumbnail, name, views).
 * Renders nothing when the list is missing or empty, so a new boost or an older backend stays clean.
 */
export function BoostTopViewedItemsCard({
  items,
  language,
}: {
  items: BoostTopViewedItem[] | null | undefined;
  language: string;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const rows = visibleTopViewedItems(items);
  if (rows.length === 0) return null;
  return (
    <View
      testID="boost-top-viewed-items"
      style={[statsStyles.topCard, { backgroundColor: colors.surface, borderColor: colors.divider }]}
    >
      <View style={statsStyles.topHeader}>
        <MaterialCommunityIcons name="trophy-outline" size={18} color={colors.primary.main} />
        <Text style={[statsStyles.topTitle, { color: colors.text.primary }]}>
          {t('business.boosts.stats.topViewedTitle', 'Most viewed items')}
        </Text>
      </View>
      {rows.map((it, i) => {
        const views = Math.round(Number(it.views_since_start));
        const url = (it.image_url ?? '').trim();
        return (
          <View key={it.inventory_item_id} testID={`boost-top-viewed-${i + 1}`} style={statsStyles.topRow}>
            <Text style={[statsStyles.topRank, { color: colors.text.secondary }]}>{i + 1}</Text>
            {url ? (
              <Image source={{ uri: url }} style={statsStyles.topThumb} resizeMode="cover" />
            ) : (
              <View
                testID={`boost-top-viewed-fallback-${i + 1}`}
                style={[statsStyles.topThumb, statsStyles.topThumbFallback, { backgroundColor: colors.primaryTint }]}
              >
                <MaterialCommunityIcons name="image-outline" size={20} color={colors.primary.main} />
              </View>
            )}
            <Text style={[statsStyles.topName, { color: colors.text.primary }]} numberOfLines={2}>
              {it.name}
            </Text>
            <Text style={[statsStyles.topViews, { color: colors.text.secondary }]}>
              {views.toLocaleString(language)}{' '}
              {views === 1
                ? t('business.boosts.stats.topViewedView', 'view')
                : t('business.boosts.stats.topViewedViews', 'views')}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];

/** KPI card: tinted icon chip, bold figure, muted label. */
export function BoostKpiCard({
  icon,
  value,
  label,
  testID,
}: {
  icon: IconName;
  value: string;
  label: string;
  testID?: string;
}) {
  const { colors } = useTheme();
  return (
    <View testID={testID} style={[statsStyles.kpi, { backgroundColor: colors.surface, borderColor: colors.divider }]}>
      <View style={[statsStyles.iconChip, { backgroundColor: colors.primaryTint }]}>
        <MaterialCommunityIcons name={icon} size={16} color={colors.primary.main} />
      </View>
      <Text style={[statsStyles.kpiValue, { color: colors.text.primary }]} numberOfLines={1}>
        {value}
      </Text>
      <Text style={[statsStyles.small, { color: colors.text.secondary }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

/** Budget pacing: spent / total, percent, remaining, rounded bar. */
export function BoostBudgetCard({
  spent,
  budget,
  remaining,
  percent,
  money,
  language,
  running,
}: {
  spent: number;
  budget: number;
  remaining: number;
  percent: number;
  money: (v: unknown) => string;
  language: string;
  running: boolean;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const pctLabel = percent.toLocaleString(language) + (language.startsWith('fr') ? '\u00A0%' : '%');
  return (
    <View testID="boost-budget-spent" style={[statsStyles.card, { backgroundColor: colors.surface, borderColor: colors.divider }]}>
      <View style={statsStyles.between}>
        <Text style={{ color: colors.text.secondary }}>{t('business.boosts.stats.budgetSpent', 'Ad budget spent')}</Text>
        <Text testID="boost-budget-percent" style={{ color: colors.primary.main, fontFamily: fontFamily.bold }}>
          {pctLabel}
        </Text>
      </View>
      <View style={statsStyles.budgetRow}>
        <Text style={[statsStyles.budgetSpent, { color: colors.text.primary }]}>{money(spent)}</Text>
        <Text style={{ color: colors.text.secondary }}>{' / ' + money(budget)}</Text>
      </View>
      <View style={[statsStyles.track, { backgroundColor: colors.surfaceInput }]}>
        <View
          style={[
            statsStyles.fill,
            { width: ((Math.max(0, Math.min(100, percent)) + '%') as DimensionValue), backgroundColor: colors.primary.main },
          ]}
        />
      </View>
      <View style={statsStyles.between}>
        <Text style={[statsStyles.small, { color: colors.text.secondary }]}>
          {t('business.boosts.stats.remaining', '{{amount}} remaining', { amount: money(remaining) })}
        </Text>
        {running ? (
          <Text style={[statsStyles.small, { color: colors.text.secondary, flexShrink: 1, textAlign: 'right' }]}>
            {t('business.boosts.stats.runsUntilSpent', 'Runs until budget is spent')}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

function BoostMetricSwitch({
  metric,
  onChange,
}: {
  metric: BoostChartMetric;
  onChange: (m: BoostChartMetric) => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const options: Array<{ key: BoostChartMetric; label: string }> = [
    { key: 'clicks', label: t('business.boosts.stats.clicks', 'Clicks') },
    { key: 'impressions', label: t('business.boosts.stats.impressions', 'Impressions') },
    { key: 'store_views', label: t('business.boosts.stats.storeViewsTab', 'Store views') },
  ];
  return (
    <View style={[statsStyles.segment, { backgroundColor: colors.surfaceInput }]} accessibilityRole="tablist">
      {options.map((o) => {
        const on = o.key === metric;
        return (
          <Pressable
            key={o.key}
            testID={'boost-chart-tab-' + o.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(o.key)}
            style={[statsStyles.segmentItem, on ? { backgroundColor: colors.surface } : null]}
          >
            <Text
              numberOfLines={1}
              style={{
                fontSize: 12,
                color: on ? colors.primary.main : colors.text.secondary,
                fontFamily: on ? fontFamily.semibold : fontFamily.regular,
              }}
            >
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const CHART_HEIGHT = 96;

/**
 * Daily bars over the campaign days. Bars are capped at BOOST_BAR_MAX_WIDTH and centered,
 * so one day of data never stretches into a block. Days without data are faint placeholders.
 */
export function BoostDailyBars({
  daily,
  language,
  storeViewsDaily,
  startIso,
  durationDays,
  endIso,
}: {
  daily: BoostDailyStat[];
  language: string;
  storeViewsDaily?: Array<{ date: string; store_views?: number | string; store_app_views?: number | string }> | null;
  startIso?: string | null;
  durationDays?: number | null;
  endIso?: string | null;
}) {
  const { colors } = useTheme();
  const [metric, setMetric] = useState<BoostChartMetric>('clicks');
  const slots = useMemo(
    () =>
      buildBoostChartSlots({
        metric,
        daily: daily as unknown as Array<Record<string, unknown>>,
        storeViewsDaily,
        startIso,
        durationDays,
        endIso,
      }),
    [metric, daily, storeViewsDaily, startIso, durationDays, endIso]
  );
  const max = Math.max(1, ...slots.map((s) => s.value));
  const dense = slots.length > 10;
  return (
    <View testID="boost-daily-chart">
      <BoostMetricSwitch metric={metric} onChange={setMetric} />
      <View style={statsStyles.bars} testID="boost-daily-bars">
        {slots.map((s) => {
          const h = s.placeholder && s.value === 0 ? 4 : Math.max(4, (s.value / max) * CHART_HEIGHT);
          return (
            <View key={s.date} style={statsStyles.barCol} testID={'boost-bar-' + s.date}>
              <Text style={[statsStyles.barValue, { color: colors.text.secondary }]} numberOfLines={1}>
                {s.value > 0 ? s.value.toLocaleString(language) : ' '}
              </Text>
              <View
                testID={'boost-bar-fill-' + s.date}
                style={{
                  width: '64%',
                  maxWidth: BOOST_BAR_MAX_WIDTH,
                  height: h,
                  borderTopLeftRadius: 6,
                  borderTopRightRadius: 6,
                  borderBottomLeftRadius: 2,
                  borderBottomRightRadius: 2,
                  backgroundColor: s.value > 0 ? colors.primary.main : colors.border,
                  opacity: s.value > 0 ? 1 : 0.6,
                }}
              />
            </View>
          );
        })}
      </View>
      <View style={[statsStyles.baseline, { backgroundColor: colors.divider }]} />
      <View style={statsStyles.labels}>
        {slots.map((s, i) => (
          <View key={s.date} style={statsStyles.barCol}>
            <Text style={[statsStyles.barLabel, { color: colors.text.secondary }]} numberOfLines={1}>
              {!dense || i % 2 === 0 || i === slots.length - 1 ? formatBoostChartDay(s.date, language) : ' '}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** Quiet "updated every 2 hours" line with a small clock icon. */
export function BoostSyncNote({ text }: { text: string }) {
  const { colors } = useTheme();
  return (
    <View style={statsStyles.syncNote}>
      <MaterialCommunityIcons name="clock-outline" size={13} color={colors.text.muted ?? colors.text.secondary} />
      <Text style={[statsStyles.small, { color: colors.text.secondary, textAlign: 'center', flexShrink: 1 }]}>{text}</Text>
    </View>
  );
}

/** Skeleton matching the stats layout while stats load. */
export function BoostStatsSkeleton() {
  return (
    <View testID="boost-stats-skeleton" style={{ gap: 12 }}>
      <SkeletonBone height={92} borderRadius={18} />
      <View style={statsStyles.row}>
        <View style={statsStyles.flexShrink}><SkeletonBone height={96} borderRadius={16} /></View>
        <View style={statsStyles.flexShrink}><SkeletonBone height={96} borderRadius={16} /></View>
      </View>
      <View style={statsStyles.row}>
        <View style={statsStyles.flexShrink}><SkeletonBone height={96} borderRadius={16} /></View>
        <View style={statsStyles.flexShrink}><SkeletonBone height={96} borderRadius={16} /></View>
      </View>
      <SkeletonBone height={110} borderRadius={16} />
      <SkeletonBone height={190} borderRadius={16} />
    </View>
  );
}

const statsStyles = StyleSheet.create({
  flexShrink: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', gap: 10 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, alignSelf: 'flex-start' },
  pillText: { fontSize: 12, fontFamily: fontFamily.semibold },
  liveDot: { width: 7, height: 7, borderRadius: 4 },
  hero: { borderRadius: 20, padding: 16, gap: 6 },
  heroTitle: { fontFamily: fontFamily.display, fontSize: 22, marginTop: 4 },
  heroSub: { fontFamily: fontFamily.semibold, fontSize: 14 },
  heroMeta: { fontSize: 13 },
  storeCard: { flexDirection: 'row', alignItems: 'center', gap: 14, borderWidth: StyleSheet.hairlineWidth, borderRadius: 18, padding: 16 },
  iconChipLg: { width: 52, height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  iconChip: { width: 28, height: 28, borderRadius: 9, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  storeValue: { fontFamily: fontFamily.bold, fontSize: 30, lineHeight: 36, fontVariant: ['tabular-nums'] },
  kpi: { flex: 1, minWidth: 0, borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, padding: 12 },
  kpiValue: { fontFamily: fontFamily.bold, fontSize: 22, fontVariant: ['tabular-nums'] },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, padding: 14, gap: 8 },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  budgetRow: { flexDirection: 'row', alignItems: 'baseline' },
  budgetSpent: { fontFamily: fontFamily.bold, fontSize: 22, fontVariant: ['tabular-nums'] },
  track: { height: 10, borderRadius: 999, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 999 },
  small: { fontSize: 12 },
  segment: { flexDirection: 'row', borderRadius: 999, padding: 3, gap: 2, marginBottom: 10 },
  segmentItem: { flex: 1, alignItems: 'center', paddingVertical: 6, paddingHorizontal: 6, borderRadius: 999 },
  bars: { flexDirection: 'row', alignItems: 'flex-end', height: CHART_HEIGHT + 18, gap: 4 },
  barCol: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', gap: 3, minWidth: 0 },
  barValue: { fontSize: 10, fontVariant: ['tabular-nums'] },
  baseline: { height: StyleSheet.hairlineWidth, marginTop: 0 },
  labels: { flexDirection: 'row', gap: 4, marginTop: 4 },
  barLabel: { fontSize: 10 },
  syncNote: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
  topCard: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 18, padding: 16, gap: 12 },
  topHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  topTitle: { fontFamily: fontFamily.semibold, fontSize: 15 },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  topRank: { width: 16, textAlign: 'center', fontFamily: fontFamily.semibold, fontSize: 13, fontVariant: ['tabular-nums'] },
  topThumb: { width: 44, height: 44, borderRadius: 10 },
  topThumbFallback: { alignItems: 'center', justifyContent: 'center' },
  topName: { flex: 1, minWidth: 0, fontSize: 14 },
  topViews: { fontFamily: fontFamily.semibold, fontSize: 13, fontVariant: ['tabular-nums'] },
});

/**
 * "Your ad" section: the in-app catalog ad preview, a hint, and (once the ad is on Meta) an
 * on-demand button that opens Meta's live preview link. The Meta link is only requested on tap.
 */
export function BoostYourAdSection({
  products,
  businessName,
  showMetaLink,
  loadMetaPreview,
}: {
  products: BoostPreviewProduct[];
  businessName: string;
  showMetaLink: boolean;
  loadMetaPreview: () => Promise<BoostAdPreviewLink>;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [loading, setLoading] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [metaPreviewUrl, setMetaPreviewUrl] = useState<string | null>(null);
  if (products.length === 0) return null;

  const openMetaPreview = async () => {
    if (loading) return;
    setLoading(true);
    setUnavailable(false);
    try {
      const res = await loadMetaPreview();
      const url = (res?.preview_url ?? '').trim();
      if (res?.available && isSafeMetaPreviewUrl(url)) {
        setMetaPreviewUrl(url);
      } else {
        setUnavailable(true);
      }
    } catch {
      setUnavailable(true);
    } finally {
      setLoading(false);
    }
  };

  return (
    <View testID="boost-your-ad" style={styles.yourAd}>
      <Text accessibilityRole="header" style={[styles.yourAdTitle, { color: colors.text.primary }]}>
        {t('business.boosts.ad.yourAd', 'Your ad')}
      </Text>
      <BoostCatalogAdPreview products={products} businessName={businessName} />
      <Text style={[styles.yourAdHint, { color: colors.text.secondary }]}>
        {t('business.boosts.ad.productsHint', 'Facebook and Instagram choose which of your products to show.')}
      </Text>
      {showMetaLink ? (
        <Button
          testID="boost-meta-preview"
          mode="text"
          icon="open-in-new"
          compact
          textColor={colors.primary.main}
          loading={loading}
          disabled={loading}
          onPress={() => void openMetaPreview()}
          style={styles.yourAdButton}
        >
          {t('business.boosts.ad.viewOnMeta', 'View live ad on Meta')}
        </Button>
      ) : null}
      <BoostMetaAdPreviewModal
        visible={metaPreviewUrl !== null}
        url={metaPreviewUrl}
        onClose={() => setMetaPreviewUrl(null)}
      />
      {showMetaLink && unavailable ? (
        <Text testID="boost-meta-preview-unavailable" style={[styles.yourAdHint, { color: colors.text.secondary }]}>
          {t('business.boosts.ad.metaUnavailable', 'Live preview isn’t available right now — see the preview above.')}
        </Text>
      ) : null}
    </View>
  );
}

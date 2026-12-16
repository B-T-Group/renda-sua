import React from 'react';
import { Image, Pressable, ScrollView, StyleSheet, View, type DimensionValue } from 'react-native';
import { Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import Svg, { Circle, Line, Text as SvgText } from 'react-native-svg';
import { useTheme } from '../../../contexts/ThemeContext';
import { fontFamily } from '../../../theme/fonts';
import type { BoostCreative, BoostDailyStat } from '../../../services/businessBoostsApi';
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
          : stage === 'draft'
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

export function BoostPriceRows({
  adBudget,
  fee,
  total,
  currency,
  feePercent,
  compact,
}: {
  adBudget: number | string;
  fee: number | string;
  total: number | string;
  currency: string;
  feePercent: number;
  compact?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const money = (v: number | string) => formatBoostMoney(v, currency, i18n.language);
  const sub = { color: colors.text.secondary, fontSize: compact ? 12 : 14 };
  return (
    <View style={{ gap: compact ? 2 : 6 }}>
      <View style={styles.priceRow}>
        <Text style={sub}>{t('business.boosts.price.adBudget', 'Ad budget')}</Text>
        <Text style={sub}>{money(adBudget)}</Text>
      </View>
      <View style={styles.priceRow}>
        <Text style={[sub, styles.flexShrink]}>
          {t('business.boosts.price.fee', 'Rendasua fee ({{percent}}%, tax included)', { percent: feePercent })}
        </Text>
        <Text style={sub}>{money(fee)}</Text>
      </View>
      {compact ? null : <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.divider }} />}
      {compact ? null : (
        <View style={styles.priceRow}>
          <Text style={{ color: colors.text.primary, fontFamily: fontFamily.bold, fontSize: 16 }}>
            {t('business.boosts.price.total', 'Total')}
          </Text>
          <Text style={{ color: colors.text.primary, fontFamily: fontFamily.bold, fontSize: 16 }}>{money(total)}</Text>
        </View>
      )}
    </View>
  );
}

function ctaKey(cta: string): [string, string] {
  if (cta === 'SHOP_NOW') return ['business.boosts.ad.cta.SHOP_NOW', 'Shop now'];
  if (cta === 'LEARN_MORE') return ['business.boosts.ad.cta.LEARN_MORE', 'Learn more'];
  return ['business.boosts.ad.cta.ORDER_NOW', 'Order now'];
}

/** A neutral ad card: how the ad reads, not a copy of Facebook's UI. */
export function BoostAdPreview({ creative, businessName }: { creative: BoostCreative; businessName: string }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const media = creative.media ?? [];
  const carousel = creative.format === 'carousel' && media.length > 1;
  const adLang = creative.language;
  return (
    <View testID="boost-ad-preview" style={[styles.ad, { borderColor: colors.divider, backgroundColor: colors.surface }]}>
      <View style={styles.adHead}>
        <View style={[styles.avatar, { backgroundColor: colors.primary.main }]}>
          <Text style={{ color: '#FFFFFF', fontFamily: fontFamily.bold }}>R</Text>
        </View>
        <View style={styles.flexShrink}>
          <Text style={{ color: colors.text.primary, fontFamily: fontFamily.semibold }} numberOfLines={1}>
            {t('business.boosts.ad.onRendasua', '{{name}} on Rendasua', { name: businessName, lng: adLang })}
          </Text>
          <Text style={{ color: colors.text.secondary, fontSize: 11 }}>
            {t('business.boosts.ad.sponsored', 'Sponsored', { lng: adLang })}
          </Text>
        </View>
      </View>
      <Text style={[styles.adText, { color: colors.text.primary }]}>{creative.primary_text}</Text>
      {carousel ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.carousel}>
          {media.map((m, i) => (
            <View key={(m.inventory_id ?? '') + i} style={[styles.carouselCard, { borderColor: colors.divider }]}>
              <Image source={{ uri: m.image_url }} style={styles.carouselImg} resizeMode="cover" />
              {m.item_name ? (
                <Text numberOfLines={1} style={[styles.carouselName, { color: colors.text.primary }]}>
                  {m.item_name}
                </Text>
              ) : null}
            </View>
          ))}
        </ScrollView>
      ) : media[0] ? (
        <Image source={{ uri: media[0].image_url }} style={styles.single} resizeMode="cover" />
      ) : null}
      <View style={[styles.adFoot, { backgroundColor: colors.surfaceInput }]}>
        <View style={styles.flexShrink}>
          <Text style={{ color: colors.text.secondary, fontSize: 10 }}>RENDASUA.COM</Text>
          <Text numberOfLines={1} style={{ color: colors.text.primary, fontFamily: fontFamily.semibold }}>
            {creative.headline}
          </Text>
        </View>
        <View style={[styles.adCta, { backgroundColor: colors.primary.main }]}>
          <Text style={{ color: '#FFFFFF', fontFamily: fontFamily.semibold, fontSize: 12 }}>
            {t(ctaKey(creative.call_to_action)[0], ctaKey(creative.call_to_action)[1], { lng: adLang })}
          </Text>
        </View>
      </View>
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

/** Clicks per day: one bar per synced day. */
export function BoostDailyBars({ daily, language }: { daily: BoostDailyStat[]; language: string }) {
  const { colors } = useTheme();
  const rows = daily.slice(-14);
  const max = Math.max(1, ...rows.map((d) => Number(d.clicks) || 0));
  return (
    <View style={styles.bars} testID="boost-daily-bars">
      {rows.map((d, i) => {
        const v = Number(d.clicks) || 0;
        const day = new Date(d.snapshot_date + 'T12:00:00Z');
        return (
          <View key={d.snapshot_date} style={styles.barCol}>
            <Text style={{ fontSize: 9, color: colors.text.secondary }}>{v}</Text>
            <View
              style={{
                width: '70%',
                height: Math.max(3, (v / max) * 70),
                borderRadius: 4,
                backgroundColor: i === rows.length - 1 ? colors.primary.main : colors.primary.light,
                opacity: i === rows.length - 1 ? 1 : 0.55,
              }}
            />
            <Text style={{ fontSize: 9, color: colors.text.secondary }}>
              {day.toLocaleDateString(language, { day: 'numeric', timeZone: 'UTC' })}
            </Text>
          </View>
        );
      })}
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
  flexShrink: { flex: 1, minWidth: 0 },
  pill: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3, alignSelf: 'flex-start' },
  pillText: { fontSize: 12, fontFamily: fontFamily.semibold },
  priceRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  ad: { borderWidth: 1, borderRadius: 14, overflow: 'hidden' },
  adHead: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10 },
  avatar: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  adText: { paddingHorizontal: 10, paddingBottom: 8, fontSize: 13, lineHeight: 18 },
  carousel: { gap: 8, paddingHorizontal: 10 },
  carouselCard: { width: 170, borderWidth: 1, borderRadius: 10, overflow: 'hidden' },
  carouselImg: { width: 170, height: 130 },
  carouselName: { padding: 6, fontSize: 12 },
  single: { width: '100%', height: 200 },
  adFoot: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, marginTop: 8 },
  adCta: { borderRadius: 8, paddingHorizontal: 12, paddingVertical: 7 },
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

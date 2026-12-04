import React, { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../../contexts/ThemeContext';
import { SkeletonBone } from '../../common/SkeletonBone';
import { earnMoney } from '../../../utils/agentHomeMode';
import type { BusinessOrder } from '../../../types/business/orders';
import {
  buildActiveOrderCardModel,
  type ActiveOrderCardModel,
} from '../../../utils/buildActiveOrderCardModel';
import { orderToPhaseInput, resolveOrderPhase } from '../../../utils/orderPhase';
import { resolveOrderPricing } from '../../../utils/orderAmounts';
import type { Order } from '../../../types/agent';
import { useOrderViewModelContext } from '../../../orders/model/useOrderViewModelContext';
import type { BusinessAttentionItem, BusinessHomeTrack } from '../../../utils/businessHomeMode';

/** Orders the business has to act on now (accept, prepare, hand over). */
export function ordersNeedingAction(orders: BusinessOrder[]): BusinessOrder[] {
  return orders.filter(
    (order) => resolveOrderPhase(orderToPhaseInput(order), 'business').hubGroup === 'action_needed'
  );
}

function useCard() {
  const { colors, borderRadius, spacing } = useTheme();
  return {
    colors,
    spacing,
    card: {
      backgroundColor: colors.surface,
      borderColor: colors.divider,
      borderRadius: borderRadius.card,
      borderWidth: 1,
      padding: spacing.md,
      marginBottom: spacing.sm,
    },
    borderRadius,
  };
}

function BlockIcon({ name, tone = 'primary' }: { name: string; tone?: 'primary' | 'warning' | 'muted' }) {
  const { colors, borderRadius } = useTheme();
  const bg = tone === 'warning' ? colors.warningTint : tone === 'muted' ? colors.surfaceInput : colors.primaryTint;
  const fg = tone === 'warning' ? colors.warning.main : tone === 'muted' ? colors.text.secondary : colors.primary.main;
  return (
    <View style={[styles.blockIcon, { backgroundColor: bg, borderRadius: borderRadius.icon }]}>
      <MaterialCommunityIcons name={name as never} size={24} color={fg} />
    </View>
  );
}

function PrimaryButton({ label, onPress, testID, light = false }: { label: string; onPress: () => void; testID?: string; light?: boolean }) {
  const { colors, borderRadius } = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.primaryBtn,
        {
          backgroundColor: light ? colors.surface : colors.primary.main,
          borderRadius: borderRadius.button,
          opacity: pressed ? 0.85 : 1,
        },
      ]}
    >
      <Text style={{ color: light ? colors.primary.main : colors.primary.contrast, fontWeight: '700', fontSize: 16 }}>{label}</Text>
    </Pressable>
  );
}

/** Block 1 (sell): orders that need the business, newest first, one tap to act. */
export function BusinessOrdersBlock({
  orders,
  loading,
  onHandleOrders,
  onOpenOrder,
  onPressCta,
}: {
  orders: BusinessOrder[];
  loading: boolean;
  onHandleOrders: () => void;
  onOpenOrder: (order: BusinessOrder, model: ActiveOrderCardModel) => void;
  onPressCta: (order: BusinessOrder, model: ActiveOrderCardModel) => void;
}) {
  const { t, i18n } = useTranslation();
  const { colors, spacing, card, borderRadius } = useCard();
  const vmCtx = useOrderViewModelContext();
  const locale = i18n.language.startsWith('fr') ? 'fr-FR' : 'en-US';
  const needing = useMemo(() => ordersNeedingAction(orders), [orders]);
  const newest = needing[0] ?? orders[0] ?? null;
  const model = useMemo(
    () => (newest ? buildActiveOrderCardModel(newest, vmCtx.t, locale) : null),
    [newest, vmCtx.t, locale]
  );

  if (!loading && orders.length === 0) {
    return (
      <View testID="home-orders-empty" style={[card, styles.row, { backgroundColor: colors.surfaceInput, borderStyle: 'dashed' }]}>
        <BlockIcon name="clipboard-text-outline" tone="muted" />
        <View style={styles.flex}>
          <Text variant="titleSmall" style={{ color: colors.text.primary, fontWeight: '700' }}>
            {t('business.home.orders.emptyTitle', 'No orders yet')}
          </Text>
          <Text variant="bodySmall" style={{ color: colors.text.secondary, marginTop: 2 }}>
            {t('business.home.orders.emptyBody', 'They appear here as soon as your first item is live.')}
          </Text>
        </View>
      </View>
    );
  }

  return (
    <View testID="home-orders-block" style={[card, { borderColor: colors.primary.main, borderWidth: 2, padding: spacing.md - 1 }]}>
      <View style={styles.row}>
        <BlockIcon name="clipboard-text-outline" />
        <View style={styles.flex}>
          <Text variant="titleMedium" style={{ color: colors.text.primary, fontWeight: '700' }}>
            {t('business.home.orders.title', 'Orders')}
          </Text>
          {loading ? (
            <SkeletonBone height={14} width={120} style={{ marginTop: 4 }} />
          ) : (
            <Text variant="bodyMedium" style={{ color: colors.text.secondary }}>
              {needing.length > 0 ? (
                <>
                  <Text style={{ color: colors.warning.main, fontWeight: '700' }}>{needing.length}</Text>{' '}
                  {t('business.home.orders.needYou', 'need your action', { count: needing.length })}
                </>
              ) : (
                t('business.home.orders.activeNone', '{{count}} active, none waiting on you', { count: orders.length })
              )}
            </Text>
          )}
        </View>
        {!loading ? (
          <Text style={[styles.bigCount, { color: colors.primary.main }]}>{needing.length}</Text>
        ) : null}
      </View>
      {loading ? (
        <SkeletonBone height={56} style={{ marginTop: spacing.sm, borderRadius: 12 }} />
      ) : newest && model ? (
        <View
          style={[styles.inner, { backgroundColor: colors.pageBackground, borderRadius: 12, marginTop: spacing.sm }]}
        >
          {/* Sibling pressables, not nested: nested ones warn on web and steal taps. */}
          <Pressable
            testID="home-orders-newest"
            accessibilityRole="button"
            onPress={() => onOpenOrder(newest, model)}
            style={styles.flex}
          >
            <Text variant="bodySmall" style={{ color: colors.text.secondary }} numberOfLines={2}>
              {t('business.home.orders.newest', 'Newest · Order #{{number}}', { number: model.orderNumber })}
            </Text>
            <Text variant="titleSmall" style={{ color: colors.text.primary, fontWeight: '700' }} numberOfLines={2}>
              {[
                t(model.fulfillmentKey, model.fulfillmentDefault),
                earnMoney(resolveOrderPricing(newest as Order).total, newest.currency || 'XAF', i18n.language),
              ]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          </Pressable>
          {model.showCta && needing.length > 0 ? (
            <Pressable
              testID="home-orders-newest-cta"
              accessibilityRole="button"
              onPress={() => onPressCta(newest, model)}
              style={[styles.ctaBtn, { backgroundColor: colors.primary.main, borderRadius: borderRadius.button }]}
            >
              <Text style={{ color: colors.primary.contrast, fontWeight: '700', textAlign: 'center' }} numberOfLines={2}>
                {t(model.ctaKey, model.ctaDefault)}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      <View style={{ marginTop: spacing.sm }}>
        <PrimaryButton
          testID="home-orders-handle"
          label={
            needing.length > 0
              ? t('business.home.orders.handleCount', 'Handle orders ({{count}})', { count: needing.length })
              : t('business.home.orders.seeAll', 'See all orders')
          }
          onPress={onHandleOrders}
        />
      </View>
    </View>
  );
}

/** Block 2: start a new item or rental from a photo. */
export function BusinessAddBlock({ track, onPress }: { track: BusinessHomeTrack; onPress: () => void }) {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius } = useTheme();
  const rent = track === 'rent';
  return (
    <Pressable
      testID={rent ? 'home-add-rental' : 'home-add-item'}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: colors.primary.main,
          borderRadius: borderRadius.card,
          padding: spacing.md,
          paddingVertical: spacing.lg,
          marginBottom: spacing.sm,
          opacity: pressed ? 0.9 : 1,
        },
      ]}
    >
      <View style={[styles.heroIcon, { borderRadius: 14 }]}>
        <MaterialCommunityIcons name="camera-plus-outline" size={30} color="#fff" />
      </View>
      <View style={styles.flex}>
        <Text variant="titleLarge" style={{ color: '#fff', fontWeight: '700' }}>
          {rent ? t('business.home.add.rentalTitle', 'Add a rental') : t('business.home.add.itemTitle', 'Add an item')}
        </Text>
        <Text variant="bodyMedium" style={{ color: 'rgba(255,255,255,0.88)', marginTop: 2 }}>
          {rent
            ? t('business.home.add.rentalBody', 'Start from a photo. Set a daily price.')
            : t('business.home.add.itemBody', 'Start from a photo. You check the name and price.')}
        </Text>
      </View>
      <MaterialCommunityIcons name="chevron-right" size={26} color="#fff" />
    </Pressable>
  );
}

/** Block 1+2 for an empty catalog: three steps and one button. */
export function BusinessFirstListingHero({ track, onPress }: { track: BusinessHomeTrack; onPress: () => void }) {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius } = useTheme();
  const rent = track === 'rent';
  const steps = rent
    ? [
        t('business.home.empty.rentStep1', 'Take a photo of the item.'),
        t('business.home.empty.rentStep2', 'Set a price per day.'),
        t('business.home.empty.rentStep3', 'Publish. Requests will show up here.'),
      ]
    : [
        t('business.home.empty.sellStep1', 'Take a photo of your product.'),
        t('business.home.empty.sellStep2', 'Check the name and the price.'),
        t('business.home.empty.sellStep3', 'Publish. Orders will show up here.'),
      ];
  return (
    <View
      testID={rent ? 'home-first-rental' : 'home-first-item'}
      style={{ backgroundColor: colors.primary.main, borderRadius: borderRadius.card, padding: spacing.lg, marginBottom: spacing.sm, gap: spacing.md }}
    >
      <View style={styles.row}>
        <View style={[styles.heroIcon, { borderRadius: 14 }]}>
          <MaterialCommunityIcons name="camera-plus-outline" size={30} color="#fff" />
        </View>
        <View style={styles.flex}>
          <Text variant="titleLarge" style={{ color: '#fff', fontWeight: '700' }}>
            {rent ? t('business.home.empty.rentTitle', 'Add your first rental') : t('business.home.empty.sellTitle', 'Add your first item')}
          </Text>
          <Text variant="bodyMedium" style={{ color: 'rgba(255,255,255,0.88)' }}>
            {t('business.home.empty.subtitle', 'It takes about a minute:')}
          </Text>
        </View>
      </View>
      {steps.map((label, i) => (
        <View key={label} style={styles.row}>
          <View style={styles.stepDot}>
            <Text style={{ color: '#fff', fontWeight: '700' }}>{i + 1}</Text>
          </View>
          <Text variant="bodyLarge" style={{ color: '#fff', flex: 1 }}>
            {label}
          </Text>
        </View>
      ))}
      <PrimaryButton
        light
        testID={rent ? 'home-first-rental-cta' : 'home-first-item-cta'}
        label={rent ? t('business.home.empty.rentCta', 'Add my first rental') : t('business.home.empty.sellCta', 'Add my first item')}
        onPress={onPress}
      />
    </View>
  );
}

/** Block 3 (sell): today's sales and orders (rentals excluded), and views over 7 days. */
export function BusinessTodayBlock({
  salesToday,
  ordersToday,
  views7d,
  currency,
  loading,
  onPress,
}: {
  salesToday: number | null | undefined;
  ordersToday: number | null | undefined;
  views7d: number | null | undefined;
  currency: string | null;
  loading: boolean;
  onPress: () => void;
}) {
  const { t, i18n } = useTranslation();
  const { colors, card } = useCard();
  const cell = (label: string, value: string, color: string, flex: number, last = false) => (
    <View style={[styles.cell, { flex, borderRightWidth: last ? 0 : StyleSheet.hairlineWidth, borderRightColor: colors.divider }]}>
      <Text variant="labelMedium" style={{ color: colors.text.secondary }}>
        {label}
      </Text>
      {loading ? (
        <SkeletonBone height={20} width={60} style={{ marginTop: 4 }} />
      ) : (
        <Text variant="titleMedium" style={{ color, fontWeight: '700', marginTop: 2 }} numberOfLines={1} adjustsFontSizeToFit>
          {value}
        </Text>
      )}
    </View>
  );
  return (
    <Pressable testID="home-today-block" accessibilityRole="button" onPress={onPress} style={card}>
      <Text variant="labelLarge" style={{ color: colors.text.secondary, fontWeight: '600', marginBottom: 8 }}>
        {t('business.home.today.title', 'Today')}
      </Text>
      <View style={{ flexDirection: 'row' }}>
        {cell(t('business.home.today.sales', 'Sales'), earnMoney(salesToday ?? 0, currency, i18n.language), colors.cta.main, 1.5)}
        {cell(t('business.home.today.orders', 'Orders'), String(ordersToday ?? 0), colors.text.primary, 1)}
        {cell(t('business.home.today.views7d', 'Views, 7 days'), String(views7d ?? 0), colors.text.primary, 1.2, true)}
      </View>
    </Pressable>
  );
}

/** Block 3 (rent): hand-overs and returns due today; return confirmations below. */
export function BusinessHandoversBlock({
  handovers,
  returns,
  loading,
  onPress,
  children,
}: {
  handovers: number | null | undefined;
  returns: number | null | undefined;
  loading: boolean;
  onPress: () => void;
  children?: React.ReactNode;
}) {
  const { t } = useTranslation();
  const { colors, spacing, card } = useCard();
  const line = (icon: string, color: string, label: string, testID: string) => (
    <View testID={testID} style={[styles.row, { paddingVertical: 4 }]}>
      <MaterialCommunityIcons name={icon as never} size={22} color={color} />
      {loading ? <SkeletonBone height={16} width={140} /> : (
        <Text variant="titleSmall" style={{ color: colors.text.primary, fontWeight: '600', flex: 1 }}>
          {label}
        </Text>
      )}
    </View>
  );
  return (
    <View style={card} testID="home-handovers-block">
      <Pressable accessibilityRole="button" onPress={onPress}>
        <Text variant="labelLarge" style={{ color: colors.text.secondary, fontWeight: '600', marginBottom: spacing.xs }}>
          {t('business.home.handovers.title', 'Hand-overs and returns today')}
        </Text>
        {line('arrow-top-right-thick', colors.primary.main, t('business.home.handovers.handovers', '{{count}} hand-overs', { count: handovers ?? 0 }), 'home-handovers-count')}
        {line('arrow-bottom-left-thick', colors.success.main, t('business.home.handovers.returns', '{{count}} returns', { count: returns ?? 0 }), 'home-returns-count')}
      </Pressable>
      {children ? <View style={{ marginTop: spacing.sm }}>{children}</View> : null}
    </View>
  );
}

const ATTENTION_ICON: Record<BusinessAttentionItem['kind'], string> = {
  setup: 'rocket-launch-outline',
  verification: 'shield-alert-outline',
  catalog: 'alert-circle-outline',
  ai_ready: 'creation',
  actions: 'bell-alert-outline',
  health: 'chart-line',
};

/** Block 4: the single most useful thing to do next, plus "See all". */
export function BusinessAttentionBlock({
  item,
  track,
  setupStepsLeft,
  total,
  onPress,
}: {
  item: BusinessAttentionItem;
  track: BusinessHomeTrack;
  setupStepsLeft: number;
  total: number;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const { colors, card } = useCard();
  const { title, body, cta } = attentionCopy(item, track, setupStepsLeft, total, t);
  return (
    <Pressable
      testID={`home-attention-${item.kind}`}
      accessibilityRole="button"
      onPress={onPress}
      style={[card, styles.row]}
    >
      <BlockIcon name={ATTENTION_ICON[item.kind]} tone={item.kind === 'setup' || item.kind === 'ai_ready' ? 'primary' : 'warning'} />
      <View style={styles.flex}>
        <Text variant="titleSmall" style={{ color: colors.text.primary, fontWeight: '700' }}>
          {title}
        </Text>
        <Text variant="bodySmall" style={{ color: colors.text.secondary, marginTop: 2 }}>
          {body}
        </Text>
      </View>
      <Text variant="labelLarge" style={{ color: colors.primary.main, fontWeight: '700' }}>
        {cta}
      </Text>
    </Pressable>
  );
}

type T = ReturnType<typeof useTranslation>['t'];

function attentionCopy(
  item: BusinessAttentionItem,
  track: BusinessHomeTrack,
  stepsLeft: number,
  total: number,
  t: T
): { title: string; body: string; cta: string } {
  const more = total > 1 ? ' ' + t('business.home.attention.more', '+{{count}} more', { count: total - 1 }) : '';
  switch (item.kind) {
    case 'setup':
      return {
        title: t('business.home.attention.setupTitle', 'Finish setup'),
        body: t('business.home.attention.setupBody', '{{count}} steps left before you can take orders.', { count: Math.max(1, stepsLeft) }),
        cta: t('business.home.attention.continue', 'Continue'),
      };
    case 'verification':
      return {
        title: t('business.home.attention.verificationTitle', 'Your store can’t take orders yet'),
        body: t('business.home.attention.verificationBody', 'Check what is missing to start selling again.') + more,
        cta: t('business.home.attention.see', 'See'),
      };
    case 'catalog': {
      const rent = track === 'rent';
      const title = rent
        ? t('business.home.attention.rentalsTitle', '{{count}} rentals need attention', { count: item.count })
        : t('business.home.attention.itemsTitle', '{{count}} items need attention', { count: item.count });
      const parts: string[] = [];
      if ((item.rejected ?? 0) > 0) parts.push(t('business.home.attention.declined', '{{count}} declined', { count: item.rejected }));
      if ((item.pending ?? 0) > 0) parts.push(t('business.home.attention.pending', '{{count}} waiting for approval', { count: item.pending }));
      return {
        title,
        body: parts.join(' · ') + more,
        cta: (item.rejected ?? 0) > 0 ? t('business.home.attention.fix', 'Fix') : t('business.home.attention.see', 'See'),
      };
    }
    case 'ai_ready':
      return {
        title: t('business.home.attention.aiTitle', '{{count}} AI results are ready', { count: item.count }),
        body: t('business.home.attention.aiBody', 'Keep or discard the cleaned-up photos and reels.') + more,
        cta: t('business.home.attention.see', 'See'),
      };
    case 'actions': {
      const named = (item.headlines ?? []).filter(Boolean);
      const shown = named.slice(0, 2);
      const extra = Math.max(0, named.length - shown.length);
      const body = shown.length
        ? shown.join(' · ') +
          (extra > 0
            ? ' ' + t('business.home.attention.more', '+{{count}} more', { count: extra })
            : '')
        : t(
            'business.home.attention.actionsBody',
            'Open your to-do list to see what’s waiting.'
          );
      return {
        title: t('business.home.attention.actionsTitle', '{{count}} things need you', { count: item.count }),
        body,
        cta: t('business.home.attention.see', 'See'),
      };
    }
    default:
      return {
        title: t('business.home.attention.healthTitle', 'Your catalog needs a fix'),
        body: t('business.home.attention.healthBody', 'Popular items are out of stock or not live yet.') + more,
        cta: t('business.home.attention.see', 'See'),
      };
  }
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  blockIcon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  bigCount: { fontSize: 36, fontWeight: '800', lineHeight: 40 },
  inner: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12 },
  // Grows with the label (FR is longer) instead of cutting it off.
  ctaBtn: { paddingHorizontal: 14, paddingVertical: 8, minHeight: 40, alignItems: 'center', justifyContent: 'center', maxWidth: 148, flexShrink: 0 },
  primaryBtn: { height: 52, alignItems: 'center', justifyContent: 'center' },
  heroIcon: { width: 56, height: 56, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' },
  stepDot: { width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(255,255,255,0.22)', alignItems: 'center', justifyContent: 'center' },
  cell: { alignItems: 'center', paddingHorizontal: 4 },
});

/** First-load placeholder for one Home tab: the four block shapes, no flash of empty states. */
export function BusinessHomeTabSkeleton({ testID }: { testID?: string }) {
  const { colors, spacing, borderRadius } = useTheme();
  const box = {
    backgroundColor: colors.surface,
    borderColor: colors.divider,
    borderWidth: 1,
    borderRadius: borderRadius.card,
    padding: spacing.md,
    marginBottom: spacing.sm,
  };
  return (
    <View testID={testID} accessibilityRole="progressbar">
      <View style={box}>
        <View style={styles.row}>
          <SkeletonBone height={48} width={48} borderRadius={borderRadius.icon} />
          <View style={styles.flex}>
            <SkeletonBone height={18} width="55%" />
            <SkeletonBone height={14} width="35%" style={{ marginTop: 6 }} />
          </View>
        </View>
        <SkeletonBone height={96} width="100%" borderRadius={borderRadius.md} style={{ marginTop: spacing.sm }} />
      </View>
      <SkeletonBone height={88} width="100%" borderRadius={borderRadius.card} style={{ marginBottom: spacing.sm }} />
      <View style={box}>
        <SkeletonBone height={14} width="30%" />
        <SkeletonBone height={24} width="80%" style={{ marginTop: 8 }} />
      </View>
      <SkeletonBone height={72} width="100%" borderRadius={borderRadius.card} />
    </View>
  );
}

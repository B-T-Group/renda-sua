import { businessOrderItemsAmount } from '../../../utils/businessOrderAmount';
import React, { useMemo, useState } from 'react';
import { FlatList, Image, Pressable, StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../../contexts/ThemeContext';
import { SkeletonBone } from '../../common/SkeletonBone';
import { Money } from '../../common/Money';
import { earnMoney } from '../../../utils/agentHomeMode';
import {
  DEFAULT_HOME_STATS_RANGE,
  homeStatsForRange,
  type HomeStatsRange,
} from '../../../utils/businessHomeStats';
import type { DashboardAggregates } from '../../../types/business/dashboard';
import type { BusinessOrder } from '../../../types/business/orders';
import {
  buildActiveOrderCardModel,
  type ActiveOrderCardModel,
} from '../../../utils/buildActiveOrderCardModel';
import { orderToPhaseInput, resolveOrderPhase } from '../../../utils/orderPhase';
import {
  HOME_NEEDS_YOU_LIMIT,
  HOME_NEEDS_YOU_LIMIT_WIDE,
  clockLabel,
  homeOrderCardFacts,
  homeOrderCtaCopy,
  homeOrderStatusCopy,
  isCashReconciliationOrder,
  splitHomeOrders,
  waitingDuration,
} from '../../../utils/businessHomeOrders';
import { useOrderViewModelContext } from '../../../orders/model/useOrderViewModelContext';
import type { BusinessAttentionItem, BusinessHomeTrack } from '../../../utils/businessHomeMode';
import { isReadyCtaKey, readyButtonColors } from '../../../utils/readyAction';
import { isCashAtPickupOrder } from '../../../utils/cashAtPickup';

/** Orders the business has to act on now (accept, prepare, hand over). */
export function ordersNeedingAction(orders: BusinessOrder[]): BusinessOrder[] {
  return orders.filter(
    (order) => resolveOrderPhase(orderToPhaseInput(order), 'business').hubGroup === 'action_needed'
  );
}

function useCard() {
  const { colors, borderRadius, spacing, swiftRadius } = useTheme();
  return {
    colors,
    spacing,
    card: {
      backgroundColor: colors.surface,
      borderColor: colors.divider,
      ...swiftRadius.card,
      borderWidth: 1,
      padding: spacing.md,
      marginBottom: spacing.sm,
    },
    borderRadius,
  };
}

function BlockIcon({ name, tone = 'primary' }: { name: string; tone?: 'primary' | 'warning' | 'muted' }) {
  const { colors, borderRadius, swiftRadius } = useTheme();
  const bg = tone === 'warning' ? colors.warningTint : tone === 'muted' ? colors.surfaceInput : colors.primaryTint;
  const fg = tone === 'warning' ? colors.warning.main : tone === 'muted' ? colors.text.secondary : colors.primary.main;
  return (
    <View style={[styles.blockIcon, { backgroundColor: bg, borderRadius: borderRadius.icon }]}>
      <MaterialCommunityIcons name={name as never} size={24} color={fg} />
    </View>
  );
}

function PrimaryButton({ label, onPress, testID, light = false }: { label: string; onPress: () => void; testID?: string; light?: boolean }) {
  const { colors, borderRadius, swiftRadius } = useTheme();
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

/** Time of day for "Waiting since": 11:20 in English, 11 h 20 in French. */
export function waitingSinceLabel(createdAt: string, language: string): string {
  return clockLabel(createdAt, language);
}

function OrderSectionLabel({ label, first = false }: { label: string; first?: boolean }) {
  const { colors } = useTheme();
  return (
    <Text
      variant="labelMedium"
      style={{
        color: colors.text.secondary,
        fontWeight: '700',
        letterSpacing: 0.6,
        textTransform: 'uppercase',
        marginTop: first ? 0 : 12,
        marginBottom: 2,
      }}
    >
      {label}
    </Text>
  );
}

/** Compact read-only row (In progress). Tap opens the order. */
function HomeOrderRow({
  order,
  last,
  onOpenOrder,
}: {
  order: BusinessOrder;
  last: boolean;
  onOpenOrder: (order: BusinessOrder, model: ActiveOrderCardModel) => void;
}) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const vmCtx = useOrderViewModelContext();
  const locale = i18n.language.startsWith('fr') ? 'fr-FR' : 'en-US';
  const model = useMemo(() => buildActiveOrderCardModel(order, vmCtx.t, locale), [order, vmCtx.t, locale]);
  const status = homeOrderStatusCopy(order, waitingSinceLabel(order.created_at, i18n.language));
  const amount = earnMoney(businessOrderItemsAmount(order), order.currency || 'XAF', i18n.language);
  const statusLine = [t(status.key, status.defaultValue, status.options), amount].join(' · ');
  const title = t('business.home.orders.rowTitle', 'Order #{{number}} · {{type}}', {
    number: model.orderNumber,
    type: t(model.fulfillmentKey, model.fulfillmentDefault),
  });
  return (
    <Pressable
      testID={`home-order-row-${order.id}`}
      accessibilityRole="button"
      onPress={() => onOpenOrder(order, model)}
      style={[
        styles.orderRow,
        { borderBottomColor: colors.divider, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth },
      ]}
    >
      <View style={styles.flex}>
        <Text variant="titleSmall" style={{ color: colors.text.primary, fontWeight: '700' }} numberOfLines={2}>
          {title}
        </Text>
        <Text variant="bodySmall" style={{ color: colors.text.secondary, marginTop: 2 }} numberOfLines={2}>
          {statusLine}
        </Text>
      </View>
      <MaterialCommunityIcons name="chevron-right" size={20} color={colors.text.secondary} />
    </Pressable>
  );
}

function CardButton({
  label,
  onPress,
  testID,
  outlined = false,
  ready = false,
  flex = 1,
}: {
  label: string;
  onPress: () => void;
  testID: string;
  outlined?: boolean;
  /** Gold "Mark ready" button, so it never looks like Accept. */
  ready?: boolean;
  flex?: number;
}) {
  const { colors, borderRadius, swiftRadius } = useTheme();
  const gold = readyButtonColors(colors);
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.cardBtn,
        {
          flex,
          borderRadius: borderRadius.button,
          backgroundColor: outlined ? 'transparent' : ready ? gold.background : colors.primary.main,
          borderColor: outlined ? colors.divider : ready ? gold.border : colors.primary.main,
          borderWidth: 1,
          opacity: pressed ? 0.85 : 1,
        },
      ]}
    >
      <Text
        style={{
          color: outlined ? colors.text.primary : ready ? gold.text : colors.primary.contrast,
          fontWeight: '700',
          textAlign: 'center',
        }}
        numberOfLines={2}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/**
 * Cash at Pickup actions for a Needs you card, loaded only when such a card renders.
 * A static import would pull the order-actions store chain (biometrics, secure store)
 * into every Home render test that imports these blocks.
 */
function CashPickupCardActions({ order, onSuccess }: { order: BusinessOrder; onSuccess?: () => void }) {
  const { BusinessOrderRowActions } =
    require('../BusinessOrderRowActions') as typeof import('../BusinessOrderRowActions');
  return <BusinessOrderRowActions order={order} onSuccess={onSuccess} variant="full" />;
}

/**
 * One Needs you order, with what the business needs to decide: what was
 * ordered (photo, name, quantity), total, delivery or pickup and where, how
 * long it has waited, the customer's note, and the action buttons.
 */
export function NeedsYouOrderCard({
  order,
  width,
  onOpenOrder,
  onPressCta,
  onDecline,
  onOrdersChanged,
}: {
  order: BusinessOrder;
  width?: number;
  onOpenOrder: (order: BusinessOrder, model: ActiveOrderCardModel) => void;
  onPressCta: (order: BusinessOrder, model: ActiveOrderCardModel) => void;
  onDecline: (order: BusinessOrder) => void;
  /** Refresh Home after a Cash at Pickup complete / no-show from the card. */
  onOrdersChanged?: () => void;
}) {
  const { t, i18n } = useTranslation();
  const { colors, borderRadius, shadows, swiftRadius } = useTheme();
  const vmCtx = useOrderViewModelContext();
  const locale = i18n.language.startsWith('fr') ? 'fr-FR' : 'en-US';
  const model = useMemo(() => buildActiveOrderCardModel(order, vmCtx.t, locale), [order, vmCtx.t, locale]);
  const facts = useMemo(() => homeOrderCardFacts(order), [order]);
  const status = homeOrderStatusCopy(order, '');
  const pending = order.current_status === 'pending' && !isCashReconciliationOrder(order);
  const cta = homeOrderCtaCopy(model.ctaKey, model.ctaDefault);
  // Ready Cash at Pickup: the business either collected the cash (complete) or the customer never came (no-show).
  const cashReady =
    order.current_status === 'ready_for_pickup' &&
    order.fulfillment_method === 'pickup' &&
    isCashAtPickupOrder(order);
  const chip = pending
    ? t('business.home.orders.card.waiting', 'Waiting {{duration}}', {
        duration: waitingDuration(order.created_at, i18n.language),
      })
    : t(status.key, status.defaultValue, status.options);
  const area = facts.area
    ? `${t(model.fulfillmentKey, model.fulfillmentDefault)} · ${facts.area}`
    : t(model.fulfillmentKey, model.fulfillmentDefault);
  const [imageFailed, setImageFailed] = useState(false);
  const showImage = !!facts.imageUrl && !imageFailed;
  return (
    <View
      testID={`home-needs-card-${order.id}`}
      style={[
        styles.needsCard,
        shadows.sm,
        {
          width,
          backgroundColor: colors.surface,
          borderColor: colors.divider,
          ...swiftRadius.card,
        },
      ]}
    >
      {/* Sibling pressables, not nested: nested ones warn on web and steal taps. */}
      <Pressable
        testID={`home-order-open-${order.id}`}
        accessibilityRole="button"
        onPress={() => onOpenOrder(order, model)}
        style={styles.cardTap}
      >
        <View style={styles.cardHead}>
          <Text variant="labelLarge" style={{ color: colors.primary.main, fontWeight: '700', flexShrink: 0 }} numberOfLines={1}>
            {t('business.home.orders.card.number', 'Order #{{number}}', { number: model.orderNumber })}
          </Text>
          <View style={[styles.chip, { backgroundColor: colors.warningTint }]}>
            <Text variant="labelSmall" style={{ color: colors.warning.main, fontWeight: '700' }} numberOfLines={1}>
              {chip}
            </Text>
          </View>
        </View>
        <View style={styles.cardBody}>
          {showImage ? (
            <Image
              testID={`home-needs-image-${order.id}`}
              source={{ uri: facts.imageUrl as string }}
              onError={() => setImageFailed(true)}
              style={[styles.thumb, { borderRadius: borderRadius.md, backgroundColor: colors.surfaceInput }]}
              resizeMode="cover"
              accessibilityIgnoresInvertColors
            />
          ) : (
            <View style={[styles.thumb, styles.thumbEmpty, { borderRadius: borderRadius.md, backgroundColor: colors.surfaceInput }]}>
              <MaterialCommunityIcons name="package-variant-closed" size={28} color={colors.text.secondary} />
            </View>
          )}
          <View style={styles.flex}>
            <Text variant="titleSmall" style={{ color: colors.text.primary, fontWeight: '700' }} numberOfLines={2}>
              {facts.itemName || t('business.home.orders.card.itemFallback', 'Item')}
            </Text>
            <Text variant="bodySmall" style={{ color: colors.text.secondary, marginTop: 2 }} numberOfLines={1}>
              {[
                t('business.home.orders.card.qty', 'Qty {{count}}', { count: facts.quantity }),
                facts.moreItems > 0
                  ? t('business.home.orders.card.moreItems', '+{{count}} more item', { count: facts.moreItems })
                  : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </Text>
            <Money
              testID={`home-needs-total-${order.id}`}
              amount={businessOrderItemsAmount(order)}
              currency={order.currency || 'XAF'}
              size="lg"
              numberOfLines={1}
              style={{ marginTop: 4 }}
            />
          </View>
        </View>
        <View style={styles.metaRow}>
          <MaterialCommunityIcons
            name={facts.fulfillment === 'pickup' ? 'store-marker-outline' : facts.fulfillment === 'shipping' ? 'truck-cargo-container' : 'bike'}
            size={16}
            color={colors.text.secondary}
          />
          <Text variant="bodySmall" style={[styles.flex, { color: colors.text.secondary }]} numberOfLines={2}>
            {facts.dueAt
              ? `${area} · ${t('business.home.orders.card.dueBy', 'Due by {{time}}', { time: clockLabel(facts.dueAt, i18n.language) })}`
              : area}
          </Text>
        </View>
        {facts.note ? (
          <View testID={`home-needs-note-${order.id}`} style={[styles.note, { backgroundColor: colors.pageBackground, borderRadius: borderRadius.md }]}>
            <MaterialCommunityIcons name="message-text-outline" size={16} color={colors.text.secondary} />
            <Text variant="bodySmall" style={[styles.flex, { color: colors.text.primary, fontStyle: 'italic' }]} numberOfLines={2}>
              {facts.note}
            </Text>
          </View>
        ) : null}
      </Pressable>
      {cashReady ? (
        <View testID={'home-order-cash-actions-' + order.id}>
          <CashPickupCardActions order={order} onSuccess={onOrdersChanged} />
        </View>
      ) : model.showCta ? (
        <View style={styles.actions}>
          {pending && facts.canDecline ? (
            <CardButton
              outlined
              testID={`home-order-decline-${order.id}`}
              label={t('business.home.orders.card.decline', 'Decline')}
              onPress={() => onDecline(order)}
            />
          ) : null}
          <CardButton
            testID={`home-order-cta-${order.id}`}
            flex={pending && facts.canDecline ? 1.6 : 1}
            ready={isReadyCtaKey(model.ctaKey)}
            label={t(cta.key, cta.defaultValue)}
            onPress={() => onPressCta(order, model)}
          />
        </View>
      ) : null}
    </View>
  );
}

/** Phone: swipe through Needs you cards with the next one peeking. Tablet: a grid. */
function NeedsYouCards({
  orders,
  wide,
  onOpenOrder,
  onPressCta,
  onDecline,
  onOrdersChanged,
}: {
  orders: BusinessOrder[];
  wide: boolean;
  onOpenOrder: (order: BusinessOrder, model: ActiveOrderCardModel) => void;
  onPressCta: (order: BusinessOrder, model: ActiveOrderCardModel) => void;
  onDecline: (order: BusinessOrder) => void;
  onOrdersChanged?: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState(0);
  const gap = 12;
  const peek = 28;
  const single = orders.length === 1;
  const cardWidth = width > 0 ? (single ? width : width - peek) : undefined;
  const step = (cardWidth ?? 0) + gap;
  const card = (order: BusinessOrder, w?: number) => (
    <NeedsYouOrderCard
      key={order.id}
      order={order}
      width={w}
      onOpenOrder={onOpenOrder}
      onPressCta={onPressCta}
      onDecline={onDecline}
      onOrdersChanged={onOrdersChanged}
    />
  );

  return (
    <View
      testID={wide ? 'home-needs-grid' : 'home-needs-carousel'}
      onLayout={(e) => {
        const w = Math.round(e.nativeEvent.layout.width);
        if (w > 0 && w !== width) setWidth(w);
      }}
    >
      <View style={styles.needsHeader}>
        <OrderSectionLabel first label={t('business.home.orders.needsYouLabel', 'Needs you')} />
        {!wide && orders.length > 1 ? (
          <Text
            testID="home-needs-indicator"
            variant="labelMedium"
            style={{ color: colors.text.secondary, fontWeight: '700' }}
          >
            {t('business.home.orders.card.indicator', '{{current}} of {{total}}', {
              current: index + 1,
              total: orders.length,
            })}
          </Text>
        ) : null}
      </View>
      {width === 0 ? (
        <View style={{ minHeight: 220 }} />
      ) : wide ? (
        <View style={[styles.grid, { gap }]}>
          {orders.map((order) => card(order, Math.floor((width - gap) / 2)))}
        </View>
      ) : (
        <FlatList
          data={orders}
          horizontal
          keyExtractor={(o) => o.id}
          showsHorizontalScrollIndicator={false}
          snapToInterval={step}
          decelerationRate="fast"
          disableIntervalMomentum
          style={{ flexGrow: 0 }}
          removeClippedSubviews={false}
          ItemSeparatorComponent={() => <View style={{ width: gap }} />}
          onScroll={(e) => {
            const next = Math.round(e.nativeEvent.contentOffset.x / Math.max(1, step));
            const clamped = Math.min(Math.max(0, next), orders.length - 1);
            if (clamped !== index) setIndex(clamped);
          }}
          scrollEventThrottle={16}
          renderItem={({ item }) => card(item, cardWidth)}
        />
      )}
    </View>
  );
}

/**
 * Block 1 (sell): "Needs you" orders as cards (accept, prepare, hand over,
 * refunds, cash to reconcile), oldest first, then a compact read-only
 * "In progress" list. See all opens the orders list.
 */
export function BusinessOrdersBlock({
  orders,
  loading,
  wide = false,
  onHandleOrders,
  onOpenOrder,
  onPressCta,
  onDecline,
  onOrdersChanged,
}: {
  orders: BusinessOrder[];
  loading: boolean;
  wide?: boolean;
  onHandleOrders: () => void;
  onOpenOrder: (order: BusinessOrder, model: ActiveOrderCardModel) => void;
  onPressCta: (order: BusinessOrder, model: ActiveOrderCardModel) => void;
  onDecline: (order: BusinessOrder) => void;
  onOrdersChanged?: () => void;
}) {
  const { t } = useTranslation();
  const { colors, spacing, card } = useCard();
  const split = useMemo(
    () => splitHomeOrders(orders, wide ? HOME_NEEDS_YOU_LIMIT_WIDE : HOME_NEEDS_YOU_LIMIT),
    [orders, wide]
  );

  if (loading) {
    return (
      <View testID="home-orders-loading" style={card}>
        <SkeletonBone height={14} width={90} />
        <SkeletonBone height={120} style={{ marginTop: spacing.sm, borderRadius: 12 }} />
      </View>
    );
  }

  if (split.total === 0) {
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
    <View testID="home-orders-block" style={{ marginBottom: spacing.sm }}>
      {split.shownNeedsYou.length > 0 ? (
        <View testID="home-orders-needs-you" style={{ marginBottom: spacing.sm }}>
          <NeedsYouCards
            orders={split.shownNeedsYou}
            wide={wide}
            onOpenOrder={onOpenOrder}
            onPressCta={onPressCta}
            onDecline={onDecline}
            onOrdersChanged={onOrdersChanged}
          />
        </View>
      ) : null}
      {split.shownInProgress.length > 0 ? (
        <View testID="home-orders-in-progress" style={[card, { marginBottom: spacing.sm }]}>
          <OrderSectionLabel first label={t('business.home.orders.inProgressLabel', 'In progress')} />
          {split.shownInProgress.map((order, i) => (
            <HomeOrderRow
              key={order.id}
              order={order}
              last={i === split.shownInProgress.length - 1}
              onOpenOrder={onOpenOrder}
            />
          ))}
        </View>
      ) : null}
      <Pressable testID="home-orders-handle" accessibilityRole="button" onPress={onHandleOrders} style={styles.seeAll}>
        <Text style={{ color: colors.primary.main, fontWeight: '700' }}>
          {t('business.home.orders.seeAllCount', 'See all ({{count}})', { count: split.total })}
        </Text>
        <MaterialCommunityIcons name="chevron-right" size={20} color={colors.primary.main} />
      </Pressable>
    </View>
  );
}

/** Block 2: start a new item or rental from a photo. */
export function BusinessAddBlock({ track, onPress }: { track: BusinessHomeTrack; onPress: () => void }) {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius, swiftRadius } = useTheme();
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
          ...swiftRadius.card,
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
            : t('business.home.add.itemBody', 'Start from a photo or import from your catalog link.')}
        </Text>
      </View>
      <MaterialCommunityIcons name="chevron-right" size={26} color="#fff" />
    </Pressable>
  );
}

/** Under "Add an item": the unfinished item on this phone, one tap back to it. */
export function BusinessResumeDraftRow({
  name,
  photoCount,
  onPress,
}: {
  name: string | null;
  photoCount: number;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const { colors, spacing, swiftRadius } = useTheme();
  const detail = name
    ? name
    : t('business.addItem.resume.photos', '{{count}} photo ready', { count: photoCount });
  return (
    <Pressable
      testID="home-resume-item"
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: colors.accent.tint,
          ...swiftRadius.card,
          padding: spacing.md,
          marginBottom: spacing.sm,
          opacity: pressed ? 0.85 : 1,
        },
      ]}
    >
      <MaterialCommunityIcons name="progress-pencil" size={24} color={colors.accent.text} />
      <View style={styles.flex}>
        <Text variant="titleSmall" style={{ color: colors.accent.text, fontWeight: '700' }}>
          {t('business.addItem.resume.title', 'Finish your item')}
        </Text>
        <Text variant="bodyMedium" numberOfLines={1} style={{ color: colors.accent.text }}>
          {detail}
        </Text>
      </View>
      <Text variant="labelLarge" style={{ color: colors.accent.text, fontWeight: '700' }}>
        {t('business.addItem.resume.action', 'Resume')}
      </Text>
      <MaterialCommunityIcons name="chevron-right" size={22} color={colors.accent.text} />
    </Pressable>
  );
}

/** Block 1+2 for an empty catalog: three steps and one button. */
export function BusinessFirstListingHero({ track, onPress }: { track: BusinessHomeTrack; onPress: () => void }) {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius, swiftRadius } = useTheme();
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
      style={{ backgroundColor: colors.primary.main, ...swiftRadius.card, padding: spacing.lg, marginBottom: spacing.sm, gap: spacing.md }}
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

/** Compact "7 days | Today" switch in the Home stats card header. */
function StatsRangeSwitch({
  range,
  onChange,
}: {
  range: HomeStatsRange;
  onChange: (range: HomeStatsRange) => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const options: Array<{ value: HomeStatsRange; label: string }> = [
    { value: '7d', label: t('business.home.stats.range7d', '7 days') },
    { value: 'today', label: t('business.home.stats.rangeToday', 'Today') },
  ];
  return (
    <View
      testID="home-stats-range"
      accessibilityRole="tablist"
      style={[styles.rangeSwitch, { backgroundColor: colors.surfaceInput ?? colors.divider }]}
    >
      {options.map((o) => {
        const selected = o.value === range;
        return (
          <Pressable
            key={o.value}
            testID={`home-stats-range-${o.value}`}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => onChange(o.value)}
            hitSlop={6}
            style={[styles.rangeOption, selected && { backgroundColor: colors.surface }]}
          >
            <Text
              variant="labelMedium"
              style={{
                color: selected ? colors.primary.main : colors.text.secondary,
                fontWeight: selected ? '700' : '500',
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

/**
 * Block 3 (sell): Sales, Orders, Views and Likes for the last 7 days by default,
 * with a "7 days | Today" switch. Every tile is a button (chevron + press
 * feedback) that opens the matching screen for the selected range.
 */
export function BusinessTodayBlock({
  aggregates,
  salesToday,
  ordersToday,
  views7d,
  likes,
  currency,
  loading,
  onPress,
  onPressSales,
  onPressOrders,
  onPressViews,
  onPressLikes,
}: {
  /** Home aggregates; when given, the card can switch between 7 days and today. */
  aggregates?: DashboardAggregates | null;
  salesToday?: number | null;
  ordersToday?: number | null;
  views7d?: number | null;
  likes?: number | null;
  currency: string | null;
  loading: boolean;
  onPress: () => void;
  /** Sales tile: opens Orders on the selected period, By item. */
  onPressSales?: (range: HomeStatsRange) => void;
  /** Orders tile: opens Orders on the selected period, Orders. */
  onPressOrders?: (range: HomeStatsRange) => void;
  /** Views tile: opens Insights. Falls back to onPress. */
  onPressViews?: () => void;
  /** Likes tile: opens the Catalog, where each item shows its likes. Falls back to onPress. */
  onPressLikes?: () => void;
}) {
  const { t, i18n } = useTranslation();
  const { colors, card } = useCard();
  const [range, setRange] = useState<HomeStatsRange>(DEFAULT_HOME_STATS_RANGE);
  const stats = aggregates
    ? homeStatsForRange(aggregates, range)
    : {
        sales: salesToday ?? 0,
        orders: ordersToday ?? 0,
        views: views7d ?? 0,
        likes: likes ?? null,
        likesAllTime: likes != null,
      };
  const likesShown = stats.likes != null;
  const rangeLabel =
    range === 'today'
      ? t('business.home.stats.rangeToday', 'Today')
      : t('business.home.stats.range7d', '7 days');

  const tile = (
    label: string,
    value: string,
    color: string,
    onTilePress: () => void,
    testID: string,
    borders: { right?: boolean; bottom?: boolean; top?: boolean }
  ) => (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${rangeLabel}: ${value}`}
      onPress={onTilePress}
      style={({ pressed }) => [
        styles.statTile,
        {
          borderRightWidth: borders.right ? StyleSheet.hairlineWidth : 0,
          borderRightColor: colors.divider,
          borderBottomWidth: borders.bottom ? StyleSheet.hairlineWidth : 0,
          borderBottomColor: colors.divider,
          paddingBottom: borders.bottom ? 10 : 2,
          paddingTop: borders.top ? 10 : 2,
          backgroundColor: pressed ? colors.surfaceInput ?? 'rgba(0,0,0,0.04)' : 'transparent',
          opacity: pressed ? 0.85 : 1,
        },
      ]}
    >
      <View style={styles.statLabelRow}>
        <Text variant="labelMedium" style={{ color: colors.text.secondary, flexShrink: 1 }} numberOfLines={1}>
          {label}
        </Text>
        <MaterialCommunityIcons name="chevron-right" size={18} color={colors.text.secondary} />
      </View>
      {loading ? (
        <SkeletonBone height={20} width={60} style={{ marginTop: 4 }} />
      ) : (
        <Text
          variant="titleMedium"
          style={{ color, fontWeight: '700', marginTop: 2 }}
          numberOfLines={1}
          adjustsFontSizeToFit
        >
          {value}
        </Text>
      )}
    </Pressable>
  );

  const salesTile = (b: { right?: boolean; bottom?: boolean }) =>
    tile(
      t('business.home.today.sales', 'Sales'),
      earnMoney(stats.sales, currency ?? '', i18n.language),
      colors.cta.main,
      () => (onPressSales ? onPressSales(range) : onPress()),
      'home-today-sales',
      b
    );
  const ordersTile = (b: { right?: boolean; bottom?: boolean }) =>
    tile(
      t('business.home.today.orders', 'Orders'),
      String(stats.orders),
      colors.text.primary,
      () => (onPressOrders ? onPressOrders(range) : onPress()),
      'home-today-orders',
      b
    );
  const viewsTile = (b: { right?: boolean; top?: boolean }) =>
    tile(
      t('business.home.stats.views', 'Views'),
      String(stats.views),
      colors.text.primary,
      onPressViews ?? onPress,
      'home-today-views',
      b
    );
  const likesTile = () =>
    tile(
      stats.likesAllTime
        ? t('business.home.stats.likesAllTime', 'Likes, all time')
        : t('business.home.today.likes', 'Likes'),
      String(stats.likes ?? 0),
      colors.text.primary,
      onPressLikes ?? onPress,
      'home-today-likes',
      { top: true }
    );

  return (
    <View testID="home-today-block" style={card}>
      <View style={styles.statsHeader}>
        <Text variant="labelLarge" style={{ color: colors.text.secondary, fontWeight: '600', flexShrink: 1 }}>
          {t('business.home.stats.title', 'Stats')}
        </Text>
        <StatsRangeSwitch range={range} onChange={setRange} />
      </View>
      {likesShown ? (
        <>
          <View style={{ flexDirection: 'row' }}>
            {salesTile({ right: true, bottom: true })}
            {ordersTile({ bottom: true })}
          </View>
          <View style={{ flexDirection: 'row' }}>
            {viewsTile({ right: true, top: true })}
            {likesTile()}
          </View>
        </>
      ) : (
        <View style={{ flexDirection: 'row' }}>
          {salesTile({ right: true })}
          {ordersTile({ right: true })}
          {viewsTile({})}
        </View>
      )}
    </View>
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
  orderRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
  seeAll: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingVertical: 8 },
  needsCard: { borderWidth: 1, padding: 14, gap: 10 },
  cardTap: { flexGrow: 1 },
  cardHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginBottom: 10 },
  chip: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, flexShrink: 1 },
  cardBody: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  thumb: { width: 72, height: 72 },
  thumbEmpty: { alignItems: 'center', justifyContent: 'center' },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10 },
  note: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, padding: 10, marginTop: 10 },
  actions: { flexDirection: 'row', gap: 10 },
  cardBtn: { minHeight: 44, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center' },
  needsHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'stretch' },
  // Grows with the label (FR is longer) instead of cutting it off.
  primaryBtn: { height: 52, alignItems: 'center', justifyContent: 'center' },
  heroIcon: { width: 56, height: 56, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' },
  stepDot: { width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(255,255,255,0.22)', alignItems: 'center', justifyContent: 'center' },
  cell: { alignItems: 'center', paddingHorizontal: 4 },
  statsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    gap: 8,
  },
  rangeSwitch: { flexDirection: 'row', borderRadius: 999, padding: 2 },
  rangeOption: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  statTile: { flex: 1, paddingHorizontal: 8, borderRadius: 8 },
  statLabelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
});

/** Orders card: section label, one needs-you card. */
function OrdersSkeleton() {
  const { spacing, card } = useCard();
  return (
    <View style={card}>
      <SkeletonBone height={14} width={90} />
      <SkeletonBone height={148} style={{ marginTop: spacing.sm, borderRadius: 12 }} />
    </View>
  );
}

/** "Add an item / rental" row: same height as the blue button, in grey. */
function AddBlockSkeleton() {
  const { spacing, borderRadius } = useCard();
  return <SkeletonBone height={118} borderRadius={borderRadius.card} style={{ marginBottom: spacing.sm }} />;
}

/** Today card: title and three stat cells. */
function TodaySkeleton() {
  const { colors, card } = useCard();
  return (
    <View style={card}>
      <SkeletonBone height={14} width="25%" style={{ marginBottom: 12 }} />
      <View style={{ flexDirection: 'row' }}>
        {[1.5, 1, 1.2].map((flex, i) => (
          <View
            key={flex}
            style={[styles.cell, { flex, borderRightWidth: i === 2 ? 0 : StyleSheet.hairlineWidth, borderRightColor: colors.divider }]}
          >
            <SkeletonBone height={12} width="60%" />
            <SkeletonBone height={20} width="50%" style={{ marginTop: 6 }} />
          </View>
        ))}
      </View>
    </View>
  );
}

/** Rental requests card: icon, title, count, link. */
function RequestsSkeleton() {
  const { card, borderRadius } = useCard();
  return (
    <View style={card}>
      <View style={styles.row}>
        <SkeletonBone height={48} width={48} borderRadius={borderRadius.icon} />
        <View style={styles.flex}>
          <SkeletonBone height={18} width="55%" />
          <SkeletonBone height={14} width="35%" style={{ marginTop: 6 }} />
        </View>
        <SkeletonBone height={36} width={28} />
      </View>
      <SkeletonBone height={16} width={120} style={{ alignSelf: 'center', marginTop: 14 }} />
    </View>
  );
}

/** Hand-overs and returns card: title and two lines. */
function HandoversSkeleton() {
  const { card } = useCard();
  return (
    <View style={card}>
      <SkeletonBone height={14} width="50%" style={{ marginBottom: 12 }} />
      <SkeletonBone height={16} width={140} style={{ marginBottom: 12 }} />
      <SkeletonBone height={16} width={110} />
    </View>
  );
}

type HomeTabContentProps = {
  track: BusinessHomeTrack;
  loading: boolean;
  sell: React.ReactNode;
  rent: React.ReactNode;
};

/** Inactive trees hidden with display:none can trip Fabric's Yoga ownership check on navigation. */
export function BusinessHomeTabContent({ track, loading, sell, rent }: HomeTabContentProps) {
  return (
    <View key={track} testID={`home-${track}-tab`}>
      {loading ? (
        <BusinessHomeTabSkeleton track={track} testID={`home-${track}-loading`} />
      ) : track === 'sell' ? sell : rent}
    </View>
  );
}

/**
 * First-load placeholder for one Home tab, in the shape of the blocks that
 * replace it (sell: orders, add, today. rent: requests, add, hand-overs), so
 * the swap to content does not move the page. Banners that only sometimes
 * exist (to-do summary, declined items, "Finish your item") are not drawn.
 */
export function BusinessHomeTabSkeleton({ testID, track = 'sell' }: { testID?: string; track?: BusinessHomeTrack }) {
  return (
    <View testID={testID} accessibilityRole="progressbar">
      {track === 'rent' ? (
        <>
          <RequestsSkeleton />
          <AddBlockSkeleton />
          <HandoversSkeleton />
        </>
      ) : (
        <>
          <OrdersSkeleton />
          <AddBlockSkeleton />
          <TodaySkeleton />
        </>
      )}
    </View>
  );
}

/** Tablet side column while Home loads: one Today-shaped card. */
export function BusinessHomeSideSkeleton({ testID }: { testID?: string }) {
  return (
    <View testID={testID} accessibilityRole="progressbar">
      <TodaySkeleton />
      <AddBlockSkeleton />
    </View>
  );
}

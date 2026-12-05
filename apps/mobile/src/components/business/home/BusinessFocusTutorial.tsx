import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../../contexts/ThemeContext';
import { earnMoney } from '../../../utils/agentHomeMode';
import type { BusinessTutorialTrack } from '../../../utils/businessHomeMode';

type CardId = 'sellAdd' | 'sellOrders' | 'sellHandover' | 'rentAdd' | 'rentRequests' | 'rentHandback';
const TRACK_CARDS: Record<BusinessTutorialTrack, CardId[]> = {
  sell: ['sellAdd', 'sellOrders', 'sellHandover'],
  rent: ['rentAdd', 'rentRequests', 'rentHandback'],
};

type Props = {
  visible: boolean;
  tracks: BusinessTutorialTrack[];
  /** Currency for the example amounts. */
  currency: string | null;
  /** Called on Skip or after the last card; both mark the tracks as seen. */
  onClose: () => void;
  /** Start on this card (captures/tests). */
  initialIndex?: number;
};

/** Three short cards per track, shown once after the focus choice. Skippable. */
export function BusinessFocusTutorial({ visible, tracks, currency, onClose, initialIndex = 0 }: Props) {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius, swiftRadius } = useTheme();
  const insets = useSafeAreaInsets();
  const cards = useMemo(() => tracks.flatMap((track) => TRACK_CARDS[track]), [tracks]);
  const [index, setIndex] = useState(initialIndex);

  useEffect(() => {
    if (visible) setIndex(initialIndex);
  }, [visible, initialIndex]);

  if (!visible || cards.length === 0) return null;
  const card = cards[Math.min(index, cards.length - 1)];
  const last = index >= cards.length - 1;

  return (
    <View
      testID={`business-tutorial-${card}`}
      style={[
        styles.flex,
        { backgroundColor: colors.pageBackground, paddingTop: insets.top, paddingBottom: insets.bottom + spacing.md },
      ]}
    >
      <View style={[styles.top, { paddingHorizontal: spacing.lg }]}>
        <Text variant="labelMedium" style={{ color: colors.text.secondary }}>
          {t('business.focus.tutorial.progress', { current: index + 1, total: cards.length })}
        </Text>
        <Pressable testID="business-tutorial-skip" accessibilityRole="button" onPress={onClose} hitSlop={12}>
          <Text variant="labelLarge" style={{ color: colors.text.secondary, fontWeight: '600' }}>
            {t('business.focus.tutorial.skip', 'Skip')}
          </Text>
        </Pressable>
      </View>
      <View style={{ paddingHorizontal: spacing.lg }}>
        <View style={[styles.panel, { backgroundColor: colors.primaryTint, borderRadius: 20, padding: spacing.md }]}>
          <View style={[styles.exampleTag, { backgroundColor: colors.warningTint }]}>
            <Text variant="labelSmall" style={{ color: colors.warning.main, fontWeight: '700' }}>
              {t('business.focus.tutorial.example', 'Example').toUpperCase()}
            </Text>
          </View>
          <CardPanel card={card} currency={currency} />
        </View>
      </View>
      <View style={[styles.flex, { paddingHorizontal: spacing.lg, paddingTop: spacing.lg }]}>
        <Text variant="headlineSmall" style={{ color: colors.text.primary, fontWeight: '700' }}>
          {t(`business.focus.tutorial.${card}.title`)}
        </Text>
        <Text variant="bodyLarge" style={{ color: colors.text.secondary, marginTop: spacing.sm, lineHeight: 24 }}>
          {t(`business.focus.tutorial.${card}.body`)}
        </Text>
      </View>
      <View style={{ paddingHorizontal: spacing.lg, gap: spacing.md }}>
        <View style={styles.dots}>
          {cards.map((c, i) => (
            <View
              key={`${c}-${i}`}
              style={{
                width: i === index ? 24 : 8,
                height: 8,
                borderRadius: 4,
                backgroundColor: i === index ? colors.primary.main : colors.divider,
              }}
            />
          ))}
        </View>
        <Button
          mode="contained"
          testID="business-tutorial-next"
          onPress={() => (last ? onClose() : setIndex(index + 1))}
          contentStyle={{ height: 48 }}
          style={{ borderRadius: borderRadius.button }}
          labelStyle={{ fontWeight: '700', fontSize: 16 }}
        >
          {last ? t('business.focus.tutorial.done', 'Got it, let’s go') : t('business.focus.tutorial.next', 'Next')}
        </Button>
      </View>
    </View>
  );
}

/** Example amounts in the business currency (FCFA after the amount). */
function exampleAmounts(currency: string | null) {
  const xaf = !currency || ['XAF', 'XOF', 'FCFA'].includes(currency.toUpperCase());
  return xaf
    ? { itemPrice: 150, orderTotal: 12500, perDay: 15000 }
    : { itemPrice: 3, orderTotal: 25, perDay: 30 };
}

function CardPanel({ card, currency }: { card: CardId; currency: string | null }) {
  const { t, i18n } = useTranslation();
  const { colors, spacing, borderRadius, swiftRadius } = useTheme();
  const money = (n: number) => earnMoney(n, currency, i18n.language);
  const ex = exampleAmounts(currency);
  const box = { backgroundColor: colors.surface, ...swiftRadius.card, padding: spacing.md, gap: spacing.sm };
  const thumb = (
    <View style={[styles.thumb, { backgroundColor: colors.primaryTint, borderRadius: 12 }]}>
      <MaterialCommunityIcons name="camera-outline" size={28} color={colors.primary.main} />
    </View>
  );
  const fakeBtn = (label: string, ghost = false) => (
    <View
      style={[
        styles.fakeBtn,
        {
          backgroundColor: ghost ? colors.surface : colors.primary.main,
          borderColor: colors.primary.main,
          borderRadius: borderRadius.button,
        },
      ]}
    >
      <Text style={{ color: ghost ? colors.primary.main : colors.primary.contrast, fontWeight: '700' }}>{label}</Text>
    </View>
  );
  const step = (icon: string, color: string, label: string, sub?: string, dim = false) => (
    <View key={label} style={[styles.line, dim ? { opacity: 0.6 } : null]}>
      <MaterialCommunityIcons name={icon as never} size={26} color={color} />
      <View>
        <Text variant="titleSmall" style={{ color: colors.text.primary, fontWeight: '700' }}>
          {label}
        </Text>
        {sub ? (
          <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
            {sub}
          </Text>
        ) : null}
      </View>
    </View>
  );

  if (card === 'sellAdd' || card === 'rentAdd') {
    const rent = card === 'rentAdd';
    return (
      <View style={box}>
        <View style={styles.line}>
          {thumb}
          <View style={styles.flex}>
            <Text variant="titleMedium" style={{ color: colors.text.primary, fontWeight: '700' }}>
              {rent ? t('business.focus.tutorial.panel.camera', 'Sony A7 camera') : t('business.focus.tutorial.panel.baguette', 'Baguette')}
            </Text>
            <Text variant="titleSmall" style={{ color: colors.text.primary, fontWeight: '700', marginTop: 4 }}>
              {rent ? `${money(ex.perDay)} ${t('business.focus.tutorial.panel.perDay', '/ day')}` : money(ex.itemPrice)}
            </Text>
          </View>
        </View>
        {rent ? (
          <View style={styles.line}>
            <MaterialCommunityIcons name="map-marker" size={16} color={colors.text.secondary} />
            <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
              {t('business.focus.tutorial.panel.where', 'Available in Akwa')}
            </Text>
          </View>
        ) : (
          <View style={[styles.pill, { backgroundColor: colors.successTint ?? colors.primaryTint }]}>
            <MaterialCommunityIcons name="check-circle" size={16} color={colors.success.main} />
            <Text variant="labelMedium" style={{ color: colors.success.main, fontWeight: '700' }}>
              {t('business.focus.tutorial.panel.live', 'Live')}
            </Text>
          </View>
        )}
      </View>
    );
  }
  if (card === 'sellOrders') {
    return (
      <View style={box}>
        <View style={styles.between}>
          <Text variant="titleMedium" style={{ color: colors.text.primary, fontWeight: '700' }}>
            {t('business.focus.tutorial.panel.order', 'Order #1042')}
          </Text>
          <Text variant="labelMedium" style={{ color: colors.warning.main, fontWeight: '700' }}>
            {t('business.home.orders.needAction', 'need action')}
          </Text>
        </View>
        <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
          {t('business.focus.tutorial.panel.pickup', 'Pickup · Akwa')} · {money(ex.orderTotal)}
        </Text>
        {fakeBtn(t('business.focus.tutorial.panel.accept', 'Accept'))}
      </View>
    );
  }
  if (card === 'rentRequests') {
    return (
      <View style={box}>
        <Text variant="titleMedium" style={{ color: colors.text.primary, fontWeight: '700' }}>
          {t('business.focus.tutorial.panel.camera', 'Sony A7 camera')}
        </Text>
        <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
          {t('business.focus.tutorial.panel.dates', 'Ama T. · 12–14 Dec · 3 days')}
        </Text>
        <View style={[styles.line, { gap: spacing.sm }]}>
          <View style={styles.flex}>{fakeBtn(t('business.focus.tutorial.panel.accept', 'Accept'))}</View>
          <View style={styles.flex}>{fakeBtn(t('business.focus.tutorial.panel.decline', 'Decline'), true)}</View>
        </View>
      </View>
    );
  }
  if (card === 'sellHandover') {
    return (
      <View style={[box, { gap: spacing.md }]}>
        {step('check-circle', colors.success.main, t('business.focus.tutorial.panel.accepted', 'Accepted'))}
        {step('package-variant', colors.primary.main, t('business.focus.tutorial.panel.ready', 'Ready'))}
        {step('flag-checkered', colors.text.disabled, t('business.focus.tutorial.panel.handedOver', 'Handed over'), undefined, true)}
      </View>
    );
  }
  return (
    <View style={[box, { gap: spacing.md }]}>
      {step(
        'check-circle',
        colors.success.main,
        t('business.focus.tutorial.panel.handover', 'Hand-over'),
        t('business.focus.tutorial.panel.confirmedAt', 'Confirmed · 10:00')
      )}
      {step('arrow-bottom-left-thick', colors.primary.main, t('business.focus.tutorial.panel.return', 'Return'), '17:00')}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 52 },
  panel: { minHeight: 300, justifyContent: 'center' },
  exampleTag: { position: 'absolute', top: 12, right: 12, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 3, zIndex: 1 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  thumb: { width: 72, height: 72, alignItems: 'center', justifyContent: 'center' },
  pill: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 4, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  fakeBtn: { height: 42, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5 },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6 },
});

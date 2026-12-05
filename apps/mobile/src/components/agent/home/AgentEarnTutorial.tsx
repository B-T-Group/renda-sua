import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../../contexts/ThemeContext';
import { earnMoney } from '../../../utils/agentHomeMode';
import type { BusinessReferralPayoutSchedule } from '../../../utils/businessReferralPayoutSchedule';
import type { AgentTutorialTrack } from '../../../utils/agentHomeMode';

/** Approved items the onboarding bonus needs (backend rule 1 in representative-compensation). */
export const ONBOARDING_BONUS_MIN_ITEMS = 2;

type CardId = 'refer' | 'start' | 'share' | 'choose' | 'deliver' | 'finish';
const TRACK_CARDS: Record<AgentTutorialTrack, CardId[]> = {
  commercial: ['refer', 'start', 'share'],
  delivery: ['choose', 'deliver', 'finish'],
};

type Props = {
  visible: boolean;
  tracks: AgentTutorialTrack[];
  schedule: BusinessReferralPayoutSchedule;
  code: string | null;
  /** Called on Skip or after the last card; both mark the tracks as seen. */
  onClose: () => void;
  /** Start on this card (captures/tests). */
  initialIndex?: number;
  /** Render the cards only — parent already presents a full-screen modal. */
  embedded?: boolean;
};

/** Three short cards per track, shown once after the earn choice. Skippable. */
export function AgentEarnTutorial({
  visible,
  tracks,
  schedule,
  code,
  onClose,
  initialIndex = 0,
  embedded = false,
}: Props) {
  const { t, i18n } = useTranslation();
  const { colors, spacing, borderRadius, swiftRadius } = useTheme();
  const insets = useSafeAreaInsets();
  const cards = useMemo(
    () => tracks.flatMap((track) => TRACK_CARDS[track]),
    [tracks]
  );
  const [index, setIndex] = useState(initialIndex);

  useEffect(() => {
    if (visible) setIndex(initialIndex);
  }, [visible, initialIndex]);

  if (cards.length === 0) return null;
  const card = cards[Math.min(index, cards.length - 1)];
  const last = index >= cards.length - 1;
  const copy = cardCopy(card, schedule, t, i18n.language);

  const body = (
      <View
        testID={`earn-tutorial-${card}`}
        style={[
          styles.flex,
          {
            backgroundColor: colors.pageBackground,
            paddingTop: insets.top,
            paddingBottom: insets.bottom + spacing.md,
          },
        ]}
      >
        <View style={[styles.top, { paddingHorizontal: spacing.lg }]}>
          <Text variant="labelMedium" style={{ color: colors.text.secondary }}>
            {t('agent.earnHome.tutorial.progress', {
              current: index + 1,
              total: cards.length,
            })}
          </Text>
          <Pressable
            testID="earn-tutorial-skip"
            accessibilityRole="button"
            onPress={onClose}
            hitSlop={12}
          >
            <Text
              variant="labelLarge"
              style={{ color: colors.text.secondary, fontWeight: '600' }}
            >
              {t('agent.earnHome.tutorial.skip', 'Skip')}
            </Text>
          </Pressable>
        </View>
        <View style={{ paddingHorizontal: spacing.lg }}>
          <View
            style={[
              styles.panel,
              {
                backgroundColor: colors.primaryTint,
                borderRadius: 20,
                padding: spacing.md,
              },
            ]}
          >
            <View
              style={[
                styles.exampleTag,
                { backgroundColor: colors.warningTint },
              ]}
            >
              <Text
                variant="labelSmall"
                style={{ color: colors.warning.main, fontWeight: '700' }}
              >
                {t('agent.earnHome.tutorial.example', 'Example').toUpperCase()}
              </Text>
            </View>
            <CardPanel card={card} schedule={schedule} code={code} />
          </View>
        </View>
        <View
          style={[
            styles.flex,
            { paddingHorizontal: spacing.lg, paddingTop: spacing.lg },
          ]}
        >
          <Text
            variant="headlineSmall"
            style={{ color: colors.text.primary, fontWeight: '700' }}
          >
            {copy.title}
          </Text>
          <Text
            variant="bodyLarge"
            style={{
              color: colors.text.secondary,
              marginTop: spacing.sm,
              lineHeight: 24,
            }}
          >
            {copy.body}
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
                  backgroundColor:
                    i === index ? colors.primary.main : colors.divider,
                }}
              />
            ))}
          </View>
          <Button
            mode="contained"
            testID="earn-tutorial-next"
            onPress={() => (last ? onClose() : setIndex(index + 1))}
            contentStyle={{ height: 48 }}
            style={{ borderRadius: borderRadius.button }}
            labelStyle={{ fontWeight: '700', fontSize: 16 }}
          >
            {last
              ? t('agent.earnHome.tutorial.done', "Got it, let's go")
              : t('agent.earnHome.tutorial.next', 'Next')}
          </Button>
        </View>
      </View>
  );

  if (embedded) return visible ? body : null;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      onRequestClose={onClose}
      presentationStyle="fullScreen"
    >
      {body}
    </Modal>
  );
}

type T = ReturnType<typeof useTranslation>['t'];

function cardCopy(
  card: CardId,
  schedule: BusinessReferralPayoutSchedule,
  t: T,
  language: string
): { title: string; body: string } {
  const money = (n: number) => earnMoney(n, schedule.currency, language);
  if (card === 'start') {
    const hasMin = schedule.catalog10MinSaleTotal > 0;
    return {
      title: t('agent.earnHome.tutorial.start.title'),
      body: hasMin
        ? t('agent.earnHome.tutorial.start.body', {
            items: ONBOARDING_BONUS_MIN_ITEMS,
            minSales: money(schedule.catalog10MinSaleTotal),
            bonus: money(schedule.catalog10Amount),
            selfBonus: money(schedule.catalogSelfAmount),
          })
        : t('agent.earnHome.tutorial.start.bodyAnySale', {
            items: ONBOARDING_BONUS_MIN_ITEMS,
            bonus: money(schedule.catalog10Amount),
          }),
    };
  }
  return {
    title: t(`agent.earnHome.tutorial.${card}.title`),
    body: t(`agent.earnHome.tutorial.${card}.body`),
  };
}

function CardPanel({
  card,
  schedule,
  code,
}: {
  card: CardId;
  schedule: BusinessReferralPayoutSchedule;
  code: string | null;
}) {
  const { t, i18n } = useTranslation();
  const { colors, spacing, borderRadius, swiftRadius } = useTheme();
  const money = (n: number) => earnMoney(n, schedule.currency, i18n.language);
  const xaf = schedule.currency === 'XAF';
  const box = {
    backgroundColor: colors.surface,
    ...swiftRadius.card,
    padding: spacing.md,
    gap: spacing.sm,
  };
  const line = (icon: string, color: string, label: string, key: string) => (
    <View key={key} style={styles.line}>
      <MaterialCommunityIcons name={icon as never} size={22} color={color} />
      <Text variant="bodyLarge" style={{ color: colors.text.primary, flex: 1 }}>
        {label}
      </Text>
    </View>
  );
  if (card === 'refer') {
    return (
      <View style={[box, { alignItems: 'center' }]}>
        <Text variant="labelMedium" style={{ color: colors.text.secondary }}>
          {t('agent.earnHome.prospect.codeTitle', 'Your referral code')}
        </Text>
        <Text
          style={{
            color: colors.primary.main,
            fontSize: 34,
            fontWeight: '700',
            letterSpacing: 6,
          }}
        >
          {code ?? 'K7M2QA'}
        </Text>
        <View
          style={[
            styles.fakeBtn,
            {
              backgroundColor: colors.primary.main,
              borderRadius: borderRadius.button,
            },
          ]}
        >
          <MaterialCommunityIcons
            name="share-variant"
            size={18}
            color={colors.primary.contrast}
          />
          <Text
            variant="labelLarge"
            style={{ color: colors.primary.contrast, fontWeight: '700' }}
          >
            {t('agent.earnHome.prospect.share', 'Share')}
          </Text>
        </View>
      </View>
    );
  }
  if (card === 'start') {
    const hasMin = schedule.catalog10MinSaleTotal > 0;
    return (
      <View style={box}>
        <View style={styles.line}>
          <MaterialCommunityIcons
            name="storefront-outline"
            size={22}
            color={colors.primary.main}
          />
          <Text
            variant="titleMedium"
            style={{ color: colors.text.primary, fontWeight: '700' }}
          >
            Chez Mama Ngozi
          </Text>
        </View>
        {line(
          'check-circle',
          colors.success.main,
          t('agent.earnHome.tutorial.start.itemsLine', {
            items: ONBOARDING_BONUS_MIN_ITEMS,
          }),
          'i'
        )}
        {line(
          'check-circle',
          colors.success.main,
          hasMin
            ? t('agent.earnHome.tutorial.start.salesLine', {
                minSales: money(schedule.catalog10MinSaleTotal),
              })
            : t('agent.earnHome.tutorial.start.anySaleLine'),
          's'
        )}
        <View style={[styles.split, { borderTopColor: colors.divider }]}>
          <Text variant="bodyMedium" style={{ color: colors.text.secondary }}>
            {t('agent.earnHome.tutorial.start.bonusLabel', 'One-time bonus')}
          </Text>
          <Text
            variant="titleMedium"
            style={{ color: colors.cta.main, fontWeight: '700' }}
          >
            {money(schedule.catalog10Amount)}
          </Text>
        </View>
      </View>
    );
  }
  if (card === 'share') {
    const sale = xaf ? 20000 : 50;
    return (
      <View style={box}>
        <View style={styles.between}>
          <Text variant="bodyMedium" style={{ color: colors.text.secondary }}>
            {t('agent.earnHome.tutorial.share.saleLabel', 'Completed sale')}
          </Text>
          <Text
            variant="titleMedium"
            style={{ color: colors.text.primary, fontWeight: '700' }}
          >
            {money(sale)}
          </Text>
        </View>
        <View style={[styles.split, { borderTopColor: colors.divider }]}>
          <Text variant="bodyMedium" style={{ color: colors.text.secondary }}>
            {t('agent.earnHome.tutorial.share.youEarn', 'You earn (1%)')}
          </Text>
          <Text
            variant="headlineSmall"
            style={{ color: colors.cta.main, fontWeight: '700' }}
          >
            + {money((sale * schedule.salePercent) / 100)}
          </Text>
        </View>
      </View>
    );
  }
  if (card === 'choose') {
    return (
      <View style={box}>
        <View style={styles.line}>
          <View
            style={[
              styles.icon,
              {
                backgroundColor: colors.primaryTint,
                borderRadius: borderRadius.icon,
              },
            ]}
          >
            <MaterialCommunityIcons
              name="storefront-outline"
              size={22}
              color={colors.primary.main}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text
              variant="titleSmall"
              style={{ color: colors.text.primary, fontWeight: '700' }}
            >
              Boulangerie Soleil
            </Text>
            <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
              {i18n.language.startsWith('fr')
                ? 'Bastos · 2,4 km'
                : 'Bastos · 2.4 km'}
            </Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text variant="labelSmall" style={{ color: colors.text.secondary }}>
              {t('agent.earnHome.tutorial.choose.youEarn', 'You earn')}
            </Text>
            <Text
              variant="titleSmall"
              style={{ color: colors.cta.main, fontWeight: '700' }}
            >
              {money(xaf ? 1200 : 8)}
            </Text>
          </View>
        </View>
        <View
          style={[
            styles.fakeBtn,
            {
              backgroundColor: colors.primary.main,
              borderRadius: borderRadius.button,
              alignSelf: 'stretch',
            },
          ]}
        >
          <Text
            variant="labelLarge"
            style={{ color: colors.primary.contrast, fontWeight: '700' }}
          >
            {t('agent.earnHome.tutorial.choose.accept', 'Accept')}
          </Text>
        </View>
      </View>
    );
  }
  if (card === 'deliver') {
    return (
      <View style={[box, { gap: spacing.md }]}>
        {line(
          'check-circle',
          colors.success.main,
          t('agent.earnHome.tutorial.deliver.pickedUp', 'Picked up'),
          'p'
        )}
        {line(
          'truck-delivery',
          colors.primary.main,
          t('agent.earnHome.tutorial.deliver.onTheWay', 'On the way'),
          'w'
        )}
        {line(
          'flag-checkered',
          colors.text.disabled,
          t('agent.earnHome.tutorial.deliver.delivered', 'Delivered'),
          'd'
        )}
      </View>
    );
  }
  return (
    <View style={box}>
      <Text variant="labelMedium" style={{ color: colors.text.secondary }}>
        {t('agent.earnHome.tutorial.finish.earned', 'Earned so far')}
      </Text>
      <Text
        variant="headlineMedium"
        style={{ color: colors.text.primary, fontWeight: '700' }}
      >
        {money(xaf ? 1200 : 8)}
      </Text>
      <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
        {t('agent.earnHome.tutorial.finish.deliveries', { count: 1 })}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 52,
  },
  panel: { minHeight: 300, justifyContent: 'center' },
  exampleTag: {
    position: 'absolute',
    top: 12,
    right: 12,
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 3,
    zIndex: 1,
  },
  line: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  between: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  split: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 12,
  },
  icon: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fakeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 16,
    height: 40,
  },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 8 },
});

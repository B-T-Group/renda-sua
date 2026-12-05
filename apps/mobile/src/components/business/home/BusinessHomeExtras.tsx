import React, { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { observer } from 'mobx-react-lite';
import { Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import { useTheme } from '../../../contexts/ThemeContext';
import { useStore } from '../../../stores/RootStore';
import { useBusinessTodoChecklist } from '../../../hooks/business/useBusinessTodoChecklist';
import type { useBusinessDashboardScreen } from '../../../hooks/business/useBusinessDashboardScreen';
import { BusinessMerchantTipCard } from '../BusinessMerchantTipCard';
import { BusinessAttentionBlock } from './BusinessHomeBlocks';
import { navigateBusinessOrdersTab } from '../../../utils/navigateBusinessTabs';
import {
  pendingApprovalCount,
  resolveHomeCelebration,
} from '../../../utils/businessTodoChecklist';

type DashboardProps = ReturnType<typeof useBusinessDashboardScreen>;
type Nav = { navigate: (screen: string, params?: Record<string, unknown>) => void };

/**
 * Small, self-contained Home additions: a one-time celebration, the To-do
 * summary, a quiet "waiting for approval" status, the promo chip, and a
 * persistent Share store link. Kept apart from the Home blocks on purpose.
 */

/** A moment, not a task: shown once, then gone. */
export const BusinessHomeCelebration = observer(function BusinessHomeCelebration({
  aggregates,
  mainInterest,
  setupMode,
  onSetupAddProduct,
  onShareStorefront,
}: Pick<DashboardProps, 'aggregates' | 'mainInterest' | 'setupMode' | 'onSetupAddProduct' | 'onShareStorefront'>) {
  const { ftue } = useStore();
  const navigation = useNavigation<Nav>();
  const id = setupMode
    ? null
    : resolveHomeCelebration({
        aggregates,
        mainInterest,
        tipsRemindersEnabled: aggregates?.tipsRemindersEnabled !== false,
        isNudgeEligible: (key) => ftue.isNudgeEligible(key),
      });
  const key = id ? `merchant-tip:${id}` : null;

  // Seen once is enough: it is done when it leaves the screen, or when tapped.
  useEffect(() => {
    if (!key) return undefined;
    void ftue.markNudgeShown(key);
    return () => {
      void ftue.convertNudge(key);
    };
  }, [ftue, key]);

  if (!id) return null;
  const act = () => {
    void ftue.convertNudge(`merchant-tip:${id}`);
    if (id === 'first_order_congrats') navigateBusinessOrdersTab(navigation as never);
    else if (id === 'catalog_10_congrats') void onShareStorefront();
    else onSetupAddProduct();
  };
  return (
    <View testID="home-celebration">
      <BusinessMerchantTipCard
        tip={{ id, kind: 'celebration' }}
        onAction={act}
        onDismiss={() => void ftue.convertNudge(`merchant-tip:${id}`)}
      />
    </View>
  );
});

/** "N things need you": the same count and names as the To-do page. */
export const BusinessHomeTodoCard = observer(function BusinessHomeTodoCard({
  props,
  onPress,
}: {
  props: DashboardProps;
  onPress: () => void;
}) {
  const checklist = useBusinessTodoChecklist(props);
  if (checklist.summaryCount <= 0) return null;
  return (
    <BusinessAttentionBlock
      item={{ kind: 'actions', count: checklist.summaryCount, headlines: checklist.headlines }}
      track="sell"
      setupStepsLeft={0}
      total={1}
      onPress={onPress}
    />
  );
});

/** Listings waiting for approval are out of the merchant's hands: a status line. */
export function BusinessHomePendingStatus({
  aggregates,
  mainInterest,
}: Pick<DashboardProps, 'aggregates' | 'mainInterest'>) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const navigation = useNavigation<Nav>();
  const pending = pendingApprovalCount(aggregates, mainInterest);
  if (pending.total <= 0) return null;
  const both = pending.sell > 0 && pending.rent > 0;
  const text = both
    ? t('business.home.pending.listings', '{{count}} listing waiting for approval', { count: pending.total })
    : pending.rent > 0
      ? t('business.home.pending.rentals', '{{count}} rental waiting for approval', { count: pending.total })
      : t('business.home.pending.items', '{{count}} item waiting for approval', { count: pending.total });
  const open = () => {
    const moderationStatus = 'proposal_pending';
    if (pending.sell === 0) {
      navigation.navigate('BusinessRentalsStudio', { tab: 'catalog', moderationStatus });
    } else {
      navigation.navigate('BusinessItemsList', { moderationStatus });
    }
  };
  return (
    <Pressable
      testID="home-pending-status"
      accessibilityRole="button"
      accessibilityLabel={text}
      onPress={open}
      hitSlop={8}
      style={styles.statusRow}
    >
      <MaterialCommunityIcons name="clock-outline" size={16} color={colors.text.secondary} />
      <Text variant="bodySmall" style={{ color: colors.text.secondary, flexShrink: 1 }}>
        {text}
      </Text>
    </Pressable>
  );
}

/** "N free orders left" is status, so it is a chip rather than a banner. */
export function BusinessHomePromoChip({ verificationStatus }: Pick<DashboardProps, 'verificationStatus'>) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const promo = verificationStatus?.launchPromo;
  if (!promo || promo.status === 'released' || promo.ordersRemaining <= 0) return null;
  return (
    <View
      testID="home-promo-chip"
      accessibilityRole="text"
      style={[styles.chip, { backgroundColor: colors.successTint }]}
    >
      <MaterialCommunityIcons name="tag-outline" size={14} color={colors.success.main} />
      <Text style={{ color: colors.success.main, fontWeight: '700', fontSize: 12 }}>
        {t('business.home.promoChip', '{{count}} free order left', { count: promo.ordersRemaining })}
      </Text>
    </View>
  );
}

/** Quiet status line: pending approval and the promo chip, only when either applies. */
export function BusinessHomeStatusRow(props: Pick<DashboardProps, 'aggregates' | 'mainInterest' | 'verificationStatus'>) {
  const pending = pendingApprovalCount(props.aggregates, props.mainInterest).total;
  const promo = props.verificationStatus?.launchPromo;
  const hasPromo = !!promo && promo.status !== 'released' && promo.ordersRemaining > 0;
  if (pending <= 0 && !hasPromo) return null;
  return (
    <View style={styles.statusWrap}>
      <BusinessHomePromoChip verificationStatus={props.verificationStatus} />
      <BusinessHomePendingStatus aggregates={props.aggregates} mainInterest={props.mainInterest} />
    </View>
  );
}

/** Persistent, in the same quiet style as Preview store. */
export function BusinessHomeShareStore({ onShare }: { onShare: () => void }) {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  return (
    <Pressable
      testID="home-share-store"
      onPress={onShare}
      accessibilityRole="button"
      accessibilityLabel={t('business.home.shareStore', 'Share store')}
      hitSlop={8}
      style={({ pressed }) => [
        styles.link,
        { marginBottom: spacing.md, opacity: pressed ? 0.7 : 1 },
      ]}
    >
      <MaterialCommunityIcons
        name="share-variant-outline"
        size={18}
        color={colors.primary.main}
        style={{ marginRight: 6 }}
      />
      <Text variant="bodyMedium" style={{ color: colors.primary.main, fontWeight: '600' }}>
        {t('business.home.shareStore', 'Share store')}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  statusWrap: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12, marginBottom: 12 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 28, flexShrink: 1 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  link: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', minHeight: 40 },
});

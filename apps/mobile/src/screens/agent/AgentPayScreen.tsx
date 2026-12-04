import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useTheme } from '../../contexts/ThemeContext';
import { useMainTabContentBottomPadding } from '../../hooks/useMainTabContentBottomPadding';
import { useAgentPayBoard } from '../../hooks/useAgentPayBoard';
import { useHoldPercentage } from '../../hooks/useHoldPercentage';
import { PayEarningsHero } from '../../components/agent/pay/PayEarningsHero';
import { PaySegmentBar } from '../../components/agent/pay/PaySegmentBar';
import { DeliveryEarningsPanel } from '../../components/agent/pay/DeliveryEarningsPanel';
import { PayStatusFilter } from '../../components/agent/pay/PayStatusFilter';
import { CommissionGridCard } from '../../components/agent/pay/CommissionGridCard';
import { MerchantCommissionCard } from '../../components/agent/pay/MerchantCommissionCard';
import { ScheduleObjectiveCard } from '../../components/agent/pay/ScheduleObjectiveCard';
import { PayGenericCard } from '../../components/agent/pay/PayGenericCard';
import { PayEmptyIllustration } from '../../components/illustrations/PayEmptyIllustration';
import UserAccountsScreen from '../shared/UserAccountsScreen';
import { isMerchantItem, isScheduleItem, itemsForSegment } from '../../utils/agentPayBoard';
import type { MainTabParamList } from '../../navigation/AgentRootNavigator';
import type { EarningItem, PayBoardStatus, PaySegment, PortfolioCommissionView } from '../../types/agentPayBoard';

export default function AgentPayScreen() {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const bottomPad = useMainTabContentBottomPadding(24);
  const route = useRoute<RouteProp<MainTabParamList, 'Pay'>>();
  const navigation = useNavigation<{
    getParent: () => {
      navigate: (name: string, params?: { tab?: 'dedicated' | 'referred' }) => void;
    } | undefined;
  }>();
  const [segment, setSegment] = useState<PaySegment>(route.params?.segment ?? 'commissions');
  const [status, setStatus] = useState<PayBoardStatus>('unpaid');
  const { board, loading, error, refetch } = useAgentPayBoard(status);
  const { holdPercentage } = useHoldPercentage(segment === 'wallet');

  useEffect(() => {
    if (route.params?.segment) setSegment(route.params.segment);
  }, [route.params?.segment]);

  useEffect(() => {
    if (segment !== 'commissions' && status === 'expired') setStatus('unpaid');
  }, [segment, status]);

  const items =
    segment === 'commissions' || segment === 'objectives'
      ? itemsForSegment(board?.items ?? [], segment)
      : [];

  const openReferrals = useCallback(() => {
    navigation.getParent()?.navigate('AgentBusinessesHub', { tab: 'referred' });
  }, [navigation]);

  return (
    <View style={[styles.flex, { backgroundColor: colors.pageBackground }]}>
      <PayEarningsHero summary={board?.summary ?? null} />
      <PaySegmentBar value={segment} onChange={setSegment} />
      {segment === 'wallet' ? (
        <View style={styles.flex}>
          {holdPercentage != null && holdPercentage > 0 ? (
            <Text
              testID="pay-hold-note"
              variant="bodySmall"
              style={{ color: colors.text.secondary, paddingHorizontal: spacing.md, paddingTop: spacing.sm }}
            >
              {t('agent.unverifiedHoldNote', 'Verify your account to reduce hold amounts.')} ({holdPercentage}%)
            </Text>
          ) : null}
          <UserAccountsScreen embedded contentBottomPadding={bottomPad} />
        </View>
      ) : segment === 'deliveries' ? (
        <DeliveryEarningsPanel bottomPad={bottomPad} />
      ) : (
        <PayList
          items={items}
          status={status}
          onStatus={setStatus}
          showExpired={segment === 'commissions'}
          portfolio={segment === 'commissions' ? board?.portfolio ?? null : null}
          loading={loading}
          error={error}
          bottomPad={bottomPad}
          emptyTitle={emptyTitle(segment, status, t)}
          showRefer={segment === 'commissions' && status !== 'paid'}
          onRefer={openReferrals}
          onRefresh={() => void refetch()}
          refreshing={loading && !!board}
        />
      )}
    </View>
  );
}

function PayList({
  items,
  status,
  onStatus,
  showExpired,
  portfolio,
  loading,
  error,
  bottomPad,
  emptyTitle,
  showRefer,
  onRefer,
  onRefresh,
  refreshing,
}: {
  items: EarningItem[];
  status: PayBoardStatus;
  onStatus: (status: PayBoardStatus) => void;
  showExpired: boolean;
  portfolio: PortfolioCommissionView | null;
  loading: boolean;
  error: string | null;
  bottomPad: number;
  emptyTitle: string;
  showRefer: boolean;
  onRefer: () => void;
  onRefresh: () => void;
  refreshing: boolean;
}) {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={colors.primary.main} />
      </View>
    );
  }

  if (error && items.length === 0) {
    return (
      <View style={[styles.centered, { padding: spacing.lg, gap: spacing.sm }]}>
        <Text variant="bodyMedium" style={{ color: colors.error.main, textAlign: 'center' }}>
          {error}
        </Text>
        <Pressable onPress={onRefresh}>
          <Text variant="labelLarge" style={{ color: colors.primary.main }}>
            {t('common.retry', 'Retry')}
          </Text>
        </Pressable>
      </View>
    );
  }

  return (
    <FlatList
      data={items}
      keyExtractor={(item) => item.id}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      ListHeaderComponent={
        <View>
          {portfolio ? <CommissionGridCard view={portfolio} onRefer={onRefer} /> : null}
          <PayStatusFilter value={status} onChange={onStatus} showExpired={showExpired} />
        </View>
      }
      contentContainerStyle={{ paddingBottom: bottomPad, flexGrow: 1 }}
      ListEmptyComponent={
        <View style={[styles.centered, { padding: spacing.lg, gap: spacing.sm }]}>
          <PayEmptyIllustration label={emptyTitle} />
          <Text variant="titleMedium" style={{ color: colors.text.primary, textAlign: 'center' }}>
            {emptyTitle}
          </Text>
          {showRefer ? (
            <Pressable onPress={onRefer}>
              <Text variant="labelLarge" style={{ color: colors.primary.main }}>
                {t('agent.pay.referBusiness', 'Refer a business')}
              </Text>
            </Pressable>
          ) : null}
        </View>
      }
      renderItem={({ item }) => <PayRow item={item} portfolioActive={!!portfolio} />}
    />
  );
}

function PayRow({ item, portfolioActive }: { item: EarningItem; portfolioActive: boolean }) {
  if (isMerchantItem(item)) {
    return <MerchantCommissionCard item={item} structure={item.structure} portfolioActive={portfolioActive} />;
  }
  if (isScheduleItem(item)) return <ScheduleObjectiveCard item={item} structure={item.structure} />;
  return <PayGenericCard item={item} />;
}

function emptyTitle(
  segment: PaySegment,
  status: PayBoardStatus,
  t: (key: string, fallback: string) => string
): string {
  if (status === 'paid') return t('agent.pay.emptyPaid', 'Nothing paid yet');
  if (status === 'expired') return t('agent.pay.emptyExpired', 'No expired commissions');
  if (segment === 'objectives') return t('agent.pay.emptyObjectives', 'No open objectives');
  return t('agent.pay.emptyCommissions', 'No unpaid commissions');
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});

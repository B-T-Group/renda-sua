import React, { useCallback } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { ActivityIndicator, Button, Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useFocusEffect, useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../contexts/ThemeContext';
import { fontFamily } from '../../theme/fonts';
import type { BusinessRootStackParamList } from '../../navigation/types';
import type { BusinessBoost } from '../../services/businessBoostsApi';
import { useBoostEligibility, useBoostList, useBoostPackages, useBoostTarget } from '../../hooks/business/useBusinessBoosts';
import { BoostUnavailable } from '../../components/business/boosts/BoostUnavailable';
import { BoostOnBehalfBanner } from '../../components/business/boosts/BoostParts';
import { BoostProgress, BoostStatusPill } from '../../components/business/boosts/BoostParts';
import {
  boostOffersUnspentChoice,
  boostSpentPercent,
  boostScopeBusinessId,
  boostStage,
  formatBoostMoney,
} from '../../utils/businessBoosts';

type Route = RouteProp<BusinessRootStackParamList, 'BusinessBoosts'>;
type Nav = NativeStackNavigationProp<BusinessRootStackParamList>;

export function boostPackageName(
  boost: Pick<BusinessBoost, 'package_id' | 'duration_days'>,
  packages: Array<{ package_id: string; name_en: string; name_fr: string }> | null,
  language: string,
  fallback: string
): string {
  const p = packages?.find((x) => x.package_id === boost.package_id);
  if (p) return language.startsWith('fr') ? p.name_fr : p.name_en;
  return fallback;
}

function BoostRow({ boost, packageName, onPress }: { boost: BusinessBoost; packageName: string; onPress: () => void }) {
  const { t, i18n } = useTranslation();
  const { colors, borderRadius } = useTheme();
  const stage = boostStage(boost.status);
  const date = (iso: string | null) =>
    iso ? new Date(iso).toLocaleDateString(i18n.language, { day: 'numeric', month: 'short' }) : '';
  let hint = '';
  if (stage === 'draft') hint = t('business.boosts.list.draftHint', 'Not paid yet. Tap to continue.');
  else if (stage === 'awaiting_payment') hint = t('business.boosts.list.awaitingHint', 'Waiting for your payment');
  else if (stage === 'rendasua_review' || stage === 'meta_review')
    hint = t('business.boosts.list.reviewHint', 'Paid {{date}} · usually within 24 hours', { date: date(boost.paid_at) });
  else if (stage === 'rejected') hint = t('business.boosts.list.rejectedHint', 'Needs a fix, or get a full refund');
  else if (stage === 'refunded')
    hint = t('business.boosts.list.refundedHint', '{{amount}} refunded to your wallet', {
      amount: formatBoostMoney(boost.refund_amount ?? 0, boost.currency, i18n.language),
    });
  else if (stage === 'completed')
    hint = boostOffersUnspentChoice(boost)
      ? t('business.boosts.list.unspentHint', 'Budget left: choose what to do')
      : t('business.boosts.list.ranHint', '{{start}} – {{end}}', { start: date(boost.starts_at ?? boost.activated_at), end: date(boost.ends_at) });
  const showProgress = stage === 'live' || stage === 'paused';
  const spent = boostSpentPercent(boost.meta_spend_to_date_cad, boost.meta_spend_cad);
  return (
    <Pressable
      testID={'boost-row-' + boost.id}
      accessibilityRole="button"
      onPress={onPress}
      style={[styles.row, { backgroundColor: colors.surface, borderColor: colors.divider, borderRadius: borderRadius.lg }]}
    >
      <View style={styles.rowHead}>
        <Text style={[styles.rowTitle, { color: colors.text.primary }]} numberOfLines={1}>
          {packageName}
        </Text>
        <BoostStatusPill stage={stage} />
      </View>
      {showProgress ? (
        <>
          <BoostProgress percent={spent} />
          <Text style={{ color: colors.text.secondary, fontSize: 12 }}>
            {stage === 'paused'
              ? t('business.boosts.list.pausedSpent', '{{percent}}% of ad budget spent · Paused', { percent: spent })
              : t('business.boosts.list.spent', '{{percent}}% of ad budget spent', { percent: spent })}
          </Text>
        </>
      ) : hint ? (
        <Text style={{ color: colors.text.secondary, fontSize: 12 }}>{hint}</Text>
      ) : null}
    </Pressable>
  );
}

/** My boosts: every boost with its status; tap opens its screen. */
export default function BusinessBoostsScreen() {
  const { t, i18n } = useTranslation();
  const { colors, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  // Set when a superuser opens another business's boosts.
  const forBusinessId = boostScopeBusinessId(route.params?.businessId);
  const routeName = route.params?.businessName;
  const target = useBoostTarget(forBusinessId);
  const scopeParams = forBusinessId ? { businessId: forBusinessId, businessName: routeName } : {};
  const list = useBoostList(forBusinessId);
  const eligibilityQ = useBoostEligibility(forBusinessId, list.data && !list.refreshing ? 'missing' : 'passive');
  const eligibility = eligibilityQ.data;
  const canPromote = eligibility?.eligible === true;
  const packages = useBoostPackages(canPromote, forBusinessId);
  const reload = list.reload;

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload])
  );

  const open = (b: BusinessBoost) => {
    if (b.status === 'draft') navigation.navigate('BusinessBoostCreate', { boostId: b.id, ...scopeParams });
    else navigation.navigate('BusinessBoostDetail', { boostId: b.id, ...scopeParams });
  };

  const rows = list.data ?? [];
  return (
    <View style={[styles.flex, { backgroundColor: colors.pageBackground }]}>
      {(list.loading && rows.length === 0) || (!eligibility && !list.error && !eligibilityQ.error) ? (
        <ActivityIndicator style={{ marginTop: spacing.xl }} />
      ) : !canPromote && rows.length === 0 && !list.error ? (
        <View style={{ padding: spacing.md }}>
          {forBusinessId ? <BoostOnBehalfBanner businessName={(target.data?.name || routeName || '').trim()} /> : null}
          <BoostUnavailable
            eligibility={eligibility}
            onBehalf={!!forBusinessId}
            onRetry={() => void reload({ force: true })}
          />
        </View>
      ) : (
        <>
        {forBusinessId ? (
          <View style={{ paddingHorizontal: spacing.md, paddingTop: spacing.md }}>
            <BoostOnBehalfBanner businessName={(target.data?.name || routeName || '').trim()} />
          </View>
        ) : null}
        <FlatList
          testID="boost-list"
          data={rows}
          keyExtractor={(b) => b.id}
          contentContainerStyle={{ padding: spacing.md, gap: spacing.sm, paddingBottom: spacing.md }}
          refreshControl={<RefreshControl refreshing={list.refreshing} onRefresh={() => void reload({ force: true })} />}
          ListHeaderComponent={
            !canPromote ? (
              <BoostUnavailable
                eligibility={eligibility}
                onBehalf={!!forBusinessId}
                showHistory={rows.length > 0}
                showBack={false}
                onRetry={() => void reload({ force: true })}
              />
            ) : null
          }
          ListEmptyComponent={
            <Text style={{ color: colors.text.secondary, textAlign: 'center', marginTop: spacing.lg }}>
              {list.error
                ? t('business.boosts.error', 'Something went wrong. Please try again.')
                : t('business.boosts.list.empty', 'No boosts yet. A boost shows your store in a Facebook ad to people nearby.')}
            </Text>
          }
          renderItem={({ item }) => (
            <BoostRow
              boost={item}
              packageName={boostPackageName(
                item,
                packages.data,
                i18n.language,
                t('business.boosts.list.daysName', '{{count}} days', { count: item.duration_days })
              )}
              onPress={() => open(item)}
            />
          )}
        />
        </>
      )}
      {canPromote ? (
      <View style={[styles.footer, { borderTopColor: colors.divider, paddingBottom: Math.max(insets.bottom, spacing.sm), backgroundColor: colors.surface }]}>
        <Button testID="boost-list-new" mode="contained" buttonColor={colors.primary.main} onPress={() => navigation.navigate('BusinessBoostCreate', forBusinessId ? scopeParams : undefined)}>
          {t('business.boosts.list.new', 'New boost')}
        </Button>
      </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { borderWidth: 1, padding: 14, gap: 6 },
  rowHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  rowTitle: { fontFamily: fontFamily.semibold, fontSize: 15, flex: 1 },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: 16, paddingTop: 10 },
});

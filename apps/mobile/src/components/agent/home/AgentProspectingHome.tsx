import React, { useEffect, useMemo } from 'react';
import { Pressable, Share, StyleSheet, View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTranslation } from 'react-i18next';
import { trackReferralShared } from '../../../utils/referralAnalytics';
import { useTheme } from '../../../contexts/ThemeContext';
import { useAgentReferredBusinesses } from '../../../hooks/useAgentReferredBusinesses';
import { useAgentCode } from '../../../hooks/useAgentCode';
import { useAgentPayBoard } from '../../../hooks/useAgentPayBoard';
import { useUserCurrency } from '../../../hooks/useUserCurrency';
import { useStore } from '../../../stores/RootStore';
import { ListCardSkeleton } from '../../common/DashboardSkeleton';
import { earnMoney } from '../../../utils/agentHomeMode';
import {
  businessReferralPayoutSchedule,
  referralEarningsExample,
  payoutCountryCode,
} from '../../../utils/businessReferralPayoutSchedule';
import {
  earningsByBusiness,
  prospectBusinessRows,
  referralEarnings,
  type ProspectBusinessRow,
} from '../../../utils/agentHomeMode';
import { AgentReferralCodeHero } from './AgentReferralCodeHero';

const MAX_ROWS = 4;

type Props = {
  /** "Both" Home: smaller code card, earnings shown in the shared strip above. */
  compact?: boolean;
  refreshKey: number;
  onOpenBusinesses: () => void;
};

/** Prospecting Home: referral code, referral earnings, the businesses I brought in. */
export function AgentProspectingHome({
  compact = false,
  refreshKey,
  onOpenBusinesses,
}: Props) {
  const { t, i18n } = useTranslation();
  const { colors, spacing, borderRadius, swiftRadius } = useTheme();
  const { market } = useStore();
  const { country } = useUserCurrency();
  const schedule = businessReferralPayoutSchedule(
    payoutCountryCode(country, market.selectedCountryCode)
  );
  const referred = useAgentReferredBusinesses(true, true);
  const { agentCode, refetch: refetchCode } = useAgentCode();
  const pay = useAgentPayBoard('all');
  const { refetch: refetchReferred } = referred;
  const { refetch: refetchPay } = pay;

  useEffect(() => {
    if (refreshKey === 0) return;
    void refetchReferred();
    void refetchPay();
    void refetchCode();
  }, [refreshKey, refetchReferred, refetchPay, refetchCode]);

  const code = referred.agentCode ?? agentCode;
  const totals = referralEarnings(pay.board?.summary);
  const currency = totals.currency ?? schedule.currency;
  const money = (n: number) => earnMoney(n, currency, i18n.language);
  const rows = useMemo(
    () =>
      prospectBusinessRows(
        referred.businesses,
        earningsByBusiness(pay.board?.items)
      ),
    [referred.businesses, pay.board?.items]
  );
  const loading = referred.loading && rows.length === 0;

  return (
    <View testID="home-prospecting">
      <AgentReferralCodeHero code={code} compact={compact} />
      {!compact && rows.length > 0 ? (
        <View
          testID="home-referral-earnings"
          style={[
            styles.earnCard,
            {
              backgroundColor: colors.surface,
              borderColor: colors.divider,
              ...swiftRadius.card,
              marginBottom: spacing.sm,
            },
          ]}
        >
          <View style={{ flex: 1 }}>
            <Text variant="labelSmall" style={{ color: colors.text.secondary }}>
              {t('agent.earnHome.prospect.earned', 'Earned from referrals')}
            </Text>
            <Text
              variant="headlineSmall"
              style={{
                color: colors.cta.main,
                fontWeight: '700',
                marginTop: 2,
              }}
            >
              {money(totals.earned)}
            </Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text variant="labelSmall" style={{ color: colors.text.secondary }}>
              {t('agent.earnHome.prospect.pending', 'Pending')}
            </Text>
            <Text
              variant="titleMedium"
              style={{
                color: colors.text.primary,
                fontWeight: '700',
                marginTop: 2,
              }}
            >
              {money(totals.pending)}
            </Text>
          </View>
        </View>
      ) : null}

      {loading ? (
        <View testID="home-prospecting-loading">
          <ListCardSkeleton count={2} />
        </View>
      ) : referred.error && rows.length === 0 ? (
        <Text
          variant="bodyMedium"
          style={{ color: colors.error.main, marginVertical: spacing.sm }}
        >
          {t(
            'agent.earnHome.prospect.loadError',
            'Could not load your businesses. Pull down to try again.'
          )}
        </Text>
      ) : rows.length === 0 ? (
        <ProspectEmptyState code={code} currency={currency} money={money} />
      ) : (
        <>
          <Pressable
            onPress={onOpenBusinesses}
            accessibilityRole="button"
            style={[
              styles.sectionHeader,
              { marginTop: spacing.xs, marginBottom: spacing.xs },
            ]}
          >
            <Text
              variant="titleMedium"
              style={{ color: colors.text.primary, fontWeight: '700' }}
            >
              {t('agent.earnHome.prospect.listTitle', 'Your businesses')}
            </Text>
            <View
              style={[styles.badge, { backgroundColor: colors.primaryTint }]}
            >
              <Text
                variant="labelSmall"
                style={{ color: colors.primary.main, fontWeight: '700' }}
              >
                {rows.length}
              </Text>
            </View>
            <View style={{ flex: 1 }} />
            <Text
              variant="labelMedium"
              style={{ color: colors.primary.main, fontWeight: '700' }}
            >
              {t('agent.earnHome.prospect.seeAll', 'See all')}
            </Text>
          </Pressable>
          <View
            testID="home-business-list"
            style={[
              styles.list,
              {
                backgroundColor: colors.surface,
                borderColor: colors.divider,
                ...swiftRadius.card,
              },
            ]}
          >
            {rows.slice(0, MAX_ROWS).map((row, index) => (
              <BusinessRow
                key={row.id}
                row={row}
                money={money}
                last={index === Math.min(rows.length, MAX_ROWS) - 1}
                onPress={onOpenBusinesses}
              />
            ))}
          </View>
        </>
      )}
    </View>
  );
}

function BusinessRow({
  row,
  money,
  last,
  onPress,
}: {
  row: ProspectBusinessRow;
  money: (n: number) => string;
  last: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const { colors, borderRadius, swiftRadius } = useTheme();
  const active = row.state === 'active';
  const sub =
    row.itemsMissing > 0
      ? t('agent.earnHome.prospect.nextItems', { count: row.itemsMissing })
      : t('agent.earnHome.prospect.products', { count: row.itemsApproved });
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={[
        styles.row,
        {
          borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth,
          borderBottomColor: colors.divider,
        },
      ]}
    >
      <View
        style={[
          styles.rowIcon,
          {
            backgroundColor: colors.primaryTint,
            borderRadius: borderRadius.icon,
          },
        ]}
      >
        <MaterialCommunityIcons
          name="storefront-outline"
          size={20}
          color={colors.primary.main}
        />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={styles.nameRow}>
          <Text
            variant="titleSmall"
            numberOfLines={1}
            style={{
              color: colors.text.primary,
              fontWeight: '700',
              flexShrink: 1,
            }}
          >
            {row.name}
          </Text>
          <View
            style={[
              styles.pill,
              {
                backgroundColor: active
                  ? colors.successTint
                  : colors.warningTint,
              },
            ]}
          >
            <Text
              variant="labelSmall"
              style={{
                color: active ? colors.success.dark : colors.warning.main,
                fontWeight: '700',
              }}
            >
              {active
                ? t('agent.earnHome.prospect.stateActive', 'Active')
                : t('agent.earnHome.prospect.stateSetup', 'Setting up')}
            </Text>
          </View>
        </View>
        <Text
          variant="bodySmall"
          style={{ color: colors.text.secondary, marginTop: 2 }}
        >
          {sub}
        </Text>
      </View>
      <Text
        variant="labelLarge"
        style={{
          color: row.earned > 0 ? colors.cta.main : colors.text.disabled,
          fontWeight: '700',
        }}
      >
        {row.earned > 0 ? `+ ${money(row.earned)}` : money(0)}
      </Text>
    </Pressable>
  );
}

function ProspectEmptyState({
  code,
  currency,
  money,
}: {
  code: string | null;
  currency: string;
  money: (n: number) => string;
}) {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius, swiftRadius } = useTheme();
  const { netProfit, earn } = referralEarningsExample(currency);
  const step = (n: number, key: string) => (
    <View key={key} style={styles.step}>
      <View style={[styles.stepNum, { backgroundColor: colors.primaryTint }]}>
        <Text
          variant="labelLarge"
          style={{ color: colors.primary.main, fontWeight: '700' }}
        >
          {n}
        </Text>
      </View>
      <Text
        variant="bodyMedium"
        style={{ color: colors.text.primary, flex: 1, paddingTop: 3 }}
      >
        {t(`agent.earnHome.prospect.${key}`)}
      </Text>
    </View>
  );
  return (
    <View
      testID="home-prospect-empty"
      style={{
        backgroundColor: colors.surface,
        borderColor: colors.divider,
        borderWidth: 1,
        ...swiftRadius.card,
        padding: spacing.md,
        gap: spacing.sm,
      }}
    >
      <View style={styles.step}>
        <View
          style={[
            styles.rowIcon,
            {
              width: 44,
              height: 44,
              backgroundColor: colors.primaryTint,
              borderRadius: borderRadius.icon,
            },
          ]}
        >
          <MaterialCommunityIcons
            name="store-plus"
            size={24}
            color={colors.primary.main}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Text
            variant="titleMedium"
            style={{ color: colors.text.primary, fontWeight: '700' }}
          >
            {t('agent.earnHome.prospect.emptyTitle', 'No businesses yet')}
          </Text>
          <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
            {t(
              'agent.earnHome.prospect.emptySubtitle',
              "Here's how to get your first:"
            )}
          </Text>
        </View>
      </View>
      {step(1, 'emptyStep1')}
      {step(2, 'emptyStep2')}
      {step(3, 'emptyStep3')}
      <View
        style={[
          styles.example,
          {
            backgroundColor: colors.pageBackground,
            borderRadius: borderRadius.md,
          },
        ]}
      >
        <View
          style={[styles.exampleTag, { backgroundColor: colors.warningTint }]}
        >
          <Text
            variant="labelSmall"
            style={{ color: colors.warning.main, fontWeight: '700' }}
          >
            {t('agent.earnHome.tutorial.example', 'Example').toUpperCase()}
          </Text>
        </View>
        <Text
          variant="bodySmall"
          style={{ color: colors.text.primary, flex: 1 }}
        >
          {t('agent.earnHome.prospect.emptyExample', {
            profit: money(netProfit),
            earn: money(earn),
          })}
        </Text>
      </View>
      <ShareCodeButton code={code} />
    </View>
  );
}

function ShareCodeButton({ code }: { code: string | null }) {
  const { t } = useTranslation();
  const { borderRadius, swiftRadius } = useTheme();
  const onPress = async () => {
    if (!code) return;
    try {
      const result = await Share.share({
        message: t('referrals.shareText', {
          defaultValue: 'Join Rendasua with my referral code {{code}}!',
          code,
        }),
      });
      if (result?.action === Share.sharedAction) {
        trackReferralShared('agent', 'native_share', 'agent_home');
      }
    } catch {
      // dismissed
    }
  };
  return (
    <Button
      mode="contained"
      icon="share-variant"
      disabled={!code}
      onPress={() => void onPress()}
      contentStyle={{ height: 48 }}
      style={{ borderRadius: borderRadius.button }}
      labelStyle={{ fontWeight: '700' }}
    >
      {t('agent.earnHome.prospect.shareMyCode', 'Share my code')}
    </Button>
  );
}

const styles = StyleSheet.create({
  earnCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  badge: { borderRadius: 99, paddingHorizontal: 8, paddingVertical: 1 },
  list: { borderWidth: 1, paddingHorizontal: 16 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
  },
  rowIcon: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  pill: { borderRadius: 99, paddingHorizontal: 9, paddingVertical: 2 },
  step: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  stepNum: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  example: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12 },
  exampleTag: { borderRadius: 6, paddingHorizontal: 7, paddingVertical: 3 },
});

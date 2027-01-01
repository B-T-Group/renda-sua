import React, { useCallback } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../contexts/ThemeContext';
import type { AccountInfoRow, PendingWithdrawalRow } from '../../types/accountWallet';
import { isLegacyWallet } from '../../utils/walletAccounts';
import { PendingWithdrawalsSection } from './PendingWithdrawalsSection';
import { formatMoney, isFcfaCurrency } from '../../utils/money';

function formatWalletBalance(amount: number, currency: string): string {
  if (isFcfaCurrency(currency)) return formatMoney(amount, currency);
  return new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export interface WalletAccountCardProps {
  account: AccountInfoRow;
  isStripeRail: boolean;
  stripeReady: boolean;
  onViewTransactions: (account: AccountInfoRow) => void;
  onWithdraw: (account: AccountInfoRow) => void;
  onTopUp: (account: AccountInfoRow) => void;
  onPendingResolved?: (message: string) => void;
}

export function WalletAccountCard({
  account,
  isStripeRail,
  stripeReady,
  onViewTransactions,
  onWithdraw,
  onTopUp,
  onPendingResolved,
}: WalletAccountCardProps) {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius, typography, shadows } = useTheme();

  const title = isLegacyWallet(account)
    ? t('accounts.personalWalletLabel', 'Personal wallet')
    : (account.business_location?.name ??
      t('accounts.locationsSection', 'Business locations'));

  const pendingWithdrawals: PendingWithdrawalRow[] =
    account.mobile_payment_transactions ?? [];
  const hasPendingWithdrawals = pendingWithdrawals.length > 0;

  // A fully reserved balance (e.g. a pending manual withdrawal request) can still
  // open Withdraw so the user can see and cancel the request.
  const withdrawDisabled =
    (account.available_balance <= 0 &&
      (isStripeRail || !(account.withheld_balance > 0))) ||
    (isStripeRail && !stripeReady) ||
    hasPendingWithdrawals;

  const handleTx = useCallback(() => onViewTransactions(account), [onViewTransactions, account]);
  const handleWithdraw = useCallback(() => onWithdraw(account), [onWithdraw, account]);
  const handleTopUp = useCallback(() => onTopUp(account), [onTopUp, account]);

  return (
    <View
      style={[
        styles.card,
        shadows.sm,
        {
          backgroundColor: colors.surface,
          borderColor: colors.divider,
          borderRadius: borderRadius.lg,
          padding: spacing.md,
        },
      ]}
    >
      <Text
        style={[
          typography.subtitle1,
          { color: colors.text.primary, fontWeight: '600' },
        ]}
        numberOfLines={1}
      >
        {title}
      </Text>

      <Text style={[typography.caption, { color: colors.text.secondary, marginTop: spacing.xs }]}>
        {t('accounts.availableBalance', 'Available balance')}
      </Text>
      <Text style={[typography.h5, { color: colors.primary.main, marginTop: 4 }]}>
        {formatWalletBalance(account.available_balance, account.currency)}
      </Text>

      {account.withheld_balance > 0 ? (
        <Pressable
          onPress={handleTx}
          accessibilityRole="button"
          accessibilityLabel={t(
            'accounts.unavailableForWithdrawal',
            '{{amount}} unavailable for withdrawal · See why',
            {
              amount: formatWalletBalance(account.withheld_balance, account.currency),
            }
          )}
          style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1, marginTop: 4 })}
        >
          <Text style={[typography.caption, { color: colors.warning.main }]}>
            {t(
              'accounts.unavailableForWithdrawal',
              '{{amount}} unavailable for withdrawal · See why',
              {
                amount: formatWalletBalance(account.withheld_balance, account.currency),
              }
            )}
          </Text>
        </Pressable>
      ) : null}

      <View style={[styles.actionsRow, { gap: spacing.xs, marginTop: spacing.md }]}>
        <Pressable
          onPress={handleTx}
          style={({ pressed }) => [
            styles.btnOutline,
            styles.btnGrow,
            {
              borderColor: colors.primary.main,
              borderRadius: borderRadius.sm,
              opacity: pressed ? 0.85 : 1,
            },
          ]}
          accessibilityRole="button"
          accessibilityLabel={t('accounts.viewTransactions', 'Transactions')}
        >
          <MaterialCommunityIcons name="history" size={18} color={colors.primary.main} />
          <Text style={[typography.button, { color: colors.primary.main }]} numberOfLines={1}>
            {t('accounts.viewTransactions', 'Transactions')}
          </Text>
        </Pressable>
        {!isStripeRail ? (
          <Pressable
            onPress={handleTopUp}
            style={({ pressed }) => [
              styles.btnOutline,
              styles.btnGrow,
              {
                borderColor: colors.primary.main,
                borderRadius: borderRadius.sm,
                opacity: pressed ? 0.85 : 1,
              },
            ]}
            accessibilityRole="button"
            accessibilityLabel={t('accounts.topUp', 'Top up')}
          >
            <MaterialCommunityIcons
              name="wallet-plus-outline"
              size={18}
              color={colors.primary.main}
            />
            <Text style={[typography.button, { color: colors.primary.main }]} numberOfLines={1}>
              {t('accounts.topUp', 'Top up')}
            </Text>
          </Pressable>
        ) : null}
      </View>

      <Pressable
        onPress={handleWithdraw}
        disabled={withdrawDisabled}
        style={({ pressed }) => [
          styles.btnFilled,
          {
            backgroundColor: colors.primary.main,
            borderRadius: borderRadius.sm,
            opacity: withdrawDisabled ? 0.45 : pressed ? 0.9 : 1,
            marginTop: spacing.sm,
          },
        ]}
        accessibilityRole="button"
        accessibilityLabel={t('accounts.withdraw', 'Withdraw')}
        accessibilityState={{ disabled: withdrawDisabled }}
      >
        <MaterialCommunityIcons
          name="bank-transfer-out"
          size={18}
          color={colors.primary.contrast}
        />
        <Text style={[typography.button, { color: colors.primary.contrast }]}>
          {t('accounts.withdraw', 'Withdraw')}
        </Text>
      </Pressable>

      {isStripeRail && !stripeReady && account.available_balance > 0 ? (
        <Text
          style={[
            typography.caption,
            { color: colors.text.secondary, marginTop: spacing.xs, textAlign: 'center' },
          ]}
        >
          {t(
            'accounts.stripePayoutSetupRequired',
            'Set up and activate Stripe payouts to withdraw.'
          )}
        </Text>
      ) : null}

      {hasPendingWithdrawals && !isStripeRail ? (
        <Text
          style={[
            typography.caption,
            { color: colors.warning.main, marginTop: spacing.xs, textAlign: 'center' },
          ]}
        >
          {t(
            'accounts.pendingWithdrawals.withdrawDisabled',
            'Resolve pending withdrawals before starting a new one.'
          )}
        </Text>
      ) : null}

      {!isStripeRail && onPendingResolved ? (
        <PendingWithdrawalsSection
          items={pendingWithdrawals}
          onResolved={onPendingResolved}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1 },
  actionsRow: { flexDirection: 'row' },
  btnOutline: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 8,
    minWidth: 0,
  },
  btnGrow: { minWidth: 0 },
  btnFilled: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
  },
});

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button, Chip, Text, TextInput } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../contexts/ThemeContext';
import { AppModal } from '../common/AppModal';
import { formatCurrency } from '../../utils/formatters';
import {
  withdrawalRequestError,
  withdrawalRequestsApi,
  type WithdrawalOptions,
  type WithdrawalPayoutMethod,
  type WithdrawalRequestRow,
} from '../../services/withdrawalRequestsApi';

export interface ManualWithdrawalRequestDialogProps {
  visible: boolean;
  accountId: string | null;
  currency: string;
  /** Options already loaded by the wallet screen when the user tapped Withdraw. */
  options: WithdrawalOptions | null;
  onDismiss: () => void;
  /** Called after a request is created or cancelled so the wallet can refresh balances. */
  onChanged: (message: string) => void;
}

const METHODS: WithdrawalPayoutMethod[] = ['bank_transfer', 'mobile_wallet', 'cash_pickup', 'other'];

function newIdempotencyKey(): string {
  return `mwr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function ManualWithdrawalRequestDialog({
  visible,
  accountId,
  currency,
  options,
  onDismiss,
  onChanged,
}: ManualWithdrawalRequestDialogProps) {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius, shadows } = useTheme();
  const insets = useSafeAreaInsets();
  const { height: screenHeight } = useWindowDimensions();

  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<WithdrawalPayoutMethod>('bank_transfer');
  const [details, setDetails] = useState('');
  const [note, setNote] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [requests, setRequests] = useState<WithdrawalRequestRow[]>([]);
  const [idemKey, setIdemKey] = useState(newIdempotencyKey);
  // Available balance can change while the dialog is open (e.g. after a cancel).
  const [availableOverride, setAvailableOverride] = useState<number | null>(null);

  const available = availableOverride ?? options?.availableBalance ?? 0;
  const minAmount = options?.minAmount ?? 150;
  const requirePin = options?.requirePin === true;
  const cur = (options?.currency || currency || 'XAF').toUpperCase();

  const loadRequests = useCallback(async () => {
    if (!accountId) return;
    try {
      const res = await withdrawalRequestsApi.list(accountId);
      setRequests(res.data ?? []);
    } catch {
      setRequests(options?.openRequests ?? []);
    }
  }, [accountId, options]);

  useEffect(() => {
    if (!visible) return;
    setAmount('');
    setMethod('bank_transfer');
    setDetails('');
    setNote('');
    setPin('');
    setError('');
    setIdemKey(newIdempotencyKey());
    setAvailableOverride(null);
    setRequests(options?.openRequests ?? []);
    void loadRequests();
  }, [visible, options, loadRequests]);

  const methodLabel = useCallback(
    (m: WithdrawalPayoutMethod) => {
      switch (m) {
        case 'bank_transfer':
          return t('withdrawalRequests.method.bank_transfer', 'Bank transfer');
        case 'mobile_wallet':
          return t('withdrawalRequests.method.mobile_wallet', 'Mobile wallet');
        case 'cash_pickup':
          return t('withdrawalRequests.method.cash_pickup', 'Cash pickup');
        default:
          return t('withdrawalRequests.method.other', 'Other');
      }
    },
    [t]
  );

  const statusLabel = useCallback(
    (s: WithdrawalRequestRow['status']) => {
      switch (s) {
        case 'pending':
          return t('withdrawalRequests.status.pending', 'Pending review');
        case 'approved':
          return t('withdrawalRequests.status.approved', 'Approved, payment on the way');
        case 'paid':
          return t('withdrawalRequests.status.paid', 'Paid');
        case 'rejected':
          return t('withdrawalRequests.status.rejected', 'Rejected');
        default:
          return t('withdrawalRequests.status.cancelled', 'Cancelled');
      }
    },
    [t]
  );

  const detailsHint =
    method === 'mobile_wallet'
      ? t('withdrawalRequests.detailsHintMobile', 'Mobile wallet phone number and account name')
      : method === 'bank_transfer'
        ? t('withdrawalRequests.detailsHintBank', 'Bank name, account holder and account number')
        : method === 'cash_pickup'
          ? t('withdrawalRequests.detailsHintCash', 'City and a contact name for the cash pickup')
          : t('withdrawalRequests.detailsHintOther', 'Tell us how you want to receive the money');

  const parsedAmount = useMemo(() => Number(amount.replace(',', '.')), [amount]);

  const submit = async () => {
    if (!accountId) return;
    setError('');
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError(t('withdrawalRequests.invalidAmount', 'Enter a valid amount.'));
      return;
    }
    if (parsedAmount < minAmount) {
      setError(
        t('withdrawalRequests.minAmount', 'The minimum withdrawal is {{amount}}.', {
          amount: formatCurrency(minAmount, cur),
        })
      );
      return;
    }
    if (parsedAmount > available) {
      setError(t('withdrawalRequests.insufficient', 'This amount is more than your available balance.'));
      return;
    }
    if (details.trim().length < 3) {
      setError(t('withdrawalRequests.detailsRequired', 'Enter where we should send the money.'));
      return;
    }
    if (method === 'mobile_wallet' && details.replace(/\D/g, '').length < 8) {
      setError(
        t('withdrawalRequests.mobilePhoneRequired', 'Enter the mobile wallet phone number in the payout details.')
      );
      return;
    }
    if (requirePin && !/^\d{4}$/.test(pin)) {
      setError(t('withdrawalRequests.pinRequired', 'Enter your 4-digit withdrawal PIN.'));
      return;
    }
    setSubmitting(true);
    try {
      await withdrawalRequestsApi.create({
        accountId,
        amount: Math.round(parsedAmount * 100) / 100,
        payoutMethod: method,
        payoutDetails: details.trim(),
        note: note.trim() || undefined,
        withdrawalPin: requirePin ? pin : undefined,
        idempotencyKey: idemKey,
      });
      onChanged(
        t(
          'withdrawalRequests.created',
          'Withdrawal request sent. The amount is reserved until it is processed.'
        )
      );
      onDismiss();
    } catch (err) {
      const { code, message } = withdrawalRequestError(err);
      if (code === 'INSUFFICIENT_FUNDS') {
        setError(t('withdrawalRequests.insufficient', 'This amount is more than your available balance.'));
      } else if (code === 'INVALID_WITHDRAWAL_PIN' || code === 'WITHDRAWAL_PIN_REQUIRED') {
        setError(t('withdrawalRequests.pinInvalid', 'Incorrect withdrawal PIN.'));
      } else {
        setError(message || t('withdrawalRequests.failed', 'The request could not be sent. Try again.'));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const cancelRequest = async (id: string) => {
    setCancellingId(id);
    setError('');
    try {
      await withdrawalRequestsApi.cancel(id);
      await Promise.all([loadRequests(), refreshAvailable()]);
      onChanged(
        t('withdrawalRequests.cancelled', 'Withdrawal request cancelled. The amount is back in your wallet.')
      );
    } catch (err) {
      const { message } = withdrawalRequestError(err);
      setError(message || t('withdrawalRequests.cancelFailed', 'The request could not be cancelled.'));
      await loadRequests();
    } finally {
      setCancellingId(null);
    }
  };

  /** Re-reads the available balance after a cancel released a reservation. */
  const refreshAvailable = useCallback(async () => {
    if (!accountId) return;
    try {
      const res = await withdrawalRequestsApi.options(accountId);
      const value = Number(res?.data?.availableBalance);
      if (Number.isFinite(value)) setAvailableOverride(value);
    } catch {
      // keep the last known balance
    }
  }, [accountId]);

  const openRequests = requests.filter((r) => r.status === 'pending' || r.status === 'approved');
  const pastRequests = requests.filter((r) => r.status !== 'pending' && r.status !== 'approved').slice(0, 5);

  return (
    <AppModal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={submitting ? undefined : onDismiss}
      statusBarTranslucent
    >
      <Pressable
        style={styles.scrim}
        onPress={submitting ? undefined : onDismiss}
        accessibilityRole="button"
        accessibilityLabel={t('common.close', 'Close')}
      >
        <Pressable
          style={[
            styles.sheet,
            shadows.md ?? {},
            {
              backgroundColor: colors.surface,
              borderRadius: borderRadius.xl ?? 20,
              paddingBottom: Math.max(insets.bottom, spacing.md),
              maxHeight: screenHeight * 0.9,
            },
          ]}
          onPress={(e) => e.stopPropagation()}
        >
          <Text variant="titleLarge" style={{ color: colors.text.primary, paddingHorizontal: spacing.lg }}>
            {t('withdrawalRequests.title', 'Request a withdrawal')}
          </Text>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingTop: spacing.sm, gap: spacing.sm }}
          >
            <Text variant="bodyMedium" style={{ color: colors.text.secondary }}>
              {t(
                'withdrawalRequests.intro',
                'Mobile Money withdrawals are not available in your country yet. Send a request and our team will pay you manually.'
              )}
            </Text>
            <Text variant="bodyMedium" style={{ color: colors.text.primary }}>
              {t('withdrawalRequests.available', 'Available: {{amount}}', {
                amount: formatCurrency(available, cur),
              })}
            </Text>

            {openRequests.length > 0 ? (
              <View style={{ gap: spacing.xs }}>
                <Text variant="titleSmall">{t('withdrawalRequests.openTitle', 'Your open requests')}</Text>
                {openRequests.map((r) => (
                  <View
                    key={r.id}
                    style={[styles.row, { borderColor: colors.divider, borderRadius: borderRadius.md ?? 12 }]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text variant="bodyMedium">
                        {formatCurrency(Number(r.amount), r.currency)} · {methodLabel(r.payout_method)}
                      </Text>
                      <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
                        {statusLabel(r.status)}
                      </Text>
                    </View>
                    {r.status === 'pending' ? (
                      <Button
                        mode="text"
                        compact
                        loading={cancellingId === r.id}
                        disabled={!!cancellingId}
                        onPress={() => void cancelRequest(r.id)}
                      >
                        {t('withdrawalRequests.cancelRequest', 'Cancel request')}
                      </Button>
                    ) : null}
                  </View>
                ))}
              </View>
            ) : null}

            <TextInput
              mode="outlined"
              label={t('withdrawalRequests.amount', 'Amount')}
              value={amount}
              onChangeText={setAmount}
              keyboardType="decimal-pad"
              disabled={submitting}
            />
            <Text variant="labelLarge">{t('withdrawalRequests.methodLabel', 'How should we pay you?')}</Text>
            <View style={styles.chips}>
              {METHODS.map((m) => (
                <Chip key={m} selected={method === m} onPress={() => setMethod(m)} disabled={submitting}>
                  {methodLabel(m)}
                </Chip>
              ))}
            </View>
            <TextInput
              mode="outlined"
              label={t('withdrawalRequests.details', 'Payout details')}
              placeholder={detailsHint}
              value={details}
              onChangeText={setDetails}
              multiline
              maxLength={500}
              disabled={submitting}
            />
            <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
              {detailsHint}
            </Text>
            <TextInput
              mode="outlined"
              label={t('withdrawalRequests.note', 'Note (optional)')}
              value={note}
              onChangeText={setNote}
              maxLength={500}
              disabled={submitting}
            />
            {requirePin ? (
              <TextInput
                mode="outlined"
                label={t('withdrawalRequests.pin', 'Withdrawal PIN')}
                value={pin}
                onChangeText={(v) => setPin(v.replace(/\D/g, '').slice(0, 4))}
                keyboardType="number-pad"
                secureTextEntry
                disabled={submitting}
              />
            ) : null}

            {error ? (
              <Text variant="bodySmall" style={{ color: colors.error.main }} accessibilityLiveRegion="polite">
                {error}
              </Text>
            ) : null}

            {pastRequests.length > 0 ? (
              <View style={{ gap: spacing.xs, marginTop: spacing.sm }}>
                <Text variant="titleSmall">{t('withdrawalRequests.historyTitle', 'Past requests')}</Text>
                {pastRequests.map((r) => (
                  <View key={r.id}>
                    <Text variant="bodySmall">
                      {formatCurrency(Number(r.amount), r.currency)} · {statusLabel(r.status)}
                      {r.status === 'paid' && r.payment_reference
                        ? ` · ${t('withdrawalRequests.reference', 'Ref. {{reference}}', { reference: r.payment_reference })}`
                        : ''}
                    </Text>
                    {r.status === 'rejected' && r.rejection_reason ? (
                      <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
                        {r.rejection_reason}
                      </Text>
                    ) : null}
                  </View>
                ))}
              </View>
            ) : null}
          </ScrollView>
          <View style={[styles.actions, { paddingHorizontal: spacing.lg, paddingTop: spacing.sm }]}>
            <Button mode="text" onPress={onDismiss} disabled={submitting}>
              {t('common.close', 'Close')}
            </Button>
            <Button mode="contained" onPress={() => void submit()} loading={submitting} disabled={submitting}>
              {t('withdrawalRequests.submit', 'Send request')}
            </Button>
          </View>
          {submitting ? <ActivityIndicator style={styles.hidden} /> : null}
        </Pressable>
      </Pressable>
    </AppModal>
  );
}

const styles = StyleSheet.create({
  scrim: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    paddingTop: 20,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    padding: 10,
    gap: 8,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
  },
  hidden: { display: 'none' },
});

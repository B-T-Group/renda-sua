import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppModal } from '../common/AppModal';
import { useTheme } from '../../contexts/ThemeContext';
import { agentApi } from '../../services/agentApi';
import type { FailedDeliveryReason } from '../../types/agent';
import {
  formatCashAmount,
  isCashAtDeliveryOrder,
  resolveMerchantCashAmount,
  type CashAtDeliveryOrderLike,
} from '../../utils/cashAtDelivery';
import {
  deliveryProblemLabel,
  deliveryProblemReasons,
  isDeliveryProblemValid,
  type DeliveryProblemOrder,
  type DeliveryProblemReimbursement,
} from '../../utils/deliveryProblem';

export type ReportDeliveryProblemOrder = DeliveryProblemOrder & {
  currency?: string | null;
};

export function ReportDeliveryProblemButton({
  onPress,
  disabled = false,
}: {
  onPress: () => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      testID="agent-report-delivery-problem-btn"
      onPress={onPress}
      disabled={disabled}
      style={[styles.link, disabled && { opacity: 0.5 }]}
    >
      <Text
        style={{
          color: colors.text.secondary,
          fontSize: 14,
          fontWeight: '500',
        }}
      >
        {t('agentDeliveryProblem.action')}
      </Text>
    </Pressable>
  );
}

interface Props {
  visible: boolean;
  order: ReportDeliveryProblemOrder | null | undefined;
  onDismiss: () => void;
  /** Must reject if the delivery could not be marked as failed. */
  onSubmit: (
    failureReasonId: string,
    notes?: string
  ) => Promise<DeliveryProblemReimbursement | void>;
}

export function ReportDeliveryProblemSheet(props: Props) {
  // Keep the same native modal; confirmation is a second step inside this sheet.
  return (
    <AppModal
      visible={props.visible && !!props.order}
      transparent
      animationType="slide"
      onRequestClose={props.onDismiss}
    >
      {props.visible && props.order ? (
        <SheetContent key={props.order.id} {...props} order={props.order} />
      ) : null}
    </AppModal>
  );
}

function SheetContent({
  order,
  onDismiss,
  onSubmit,
}: Props & { order: ReportDeliveryProblemOrder }) {
  const { t, i18n } = useTranslation();
  const { colors, borderRadius } = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [reasons, setReasons] = useState<FailedDeliveryReason[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [selectedId, setSelectedId] = useState('');
  const [notes, setNotes] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reimbursed, setReimbursed] =
    useState<DeliveryProblemReimbursement | null>(null);
  const lock = useRef(false);
  const lang = i18n.language?.startsWith('fr') ? 'fr' : 'en';

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(false);
    agentApi.failedDeliveries
      .getReasons(lang)
      .then((res) => {
        if (!active) return;
        const list = res.reasons ?? [];
        setReasons(list);
        setLoadError(list.filter((r) => r.is_active).length === 0);
      })
      .catch(() => {
        if (active) setLoadError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [lang, attempt]);

  const visibleReasons = deliveryProblemReasons(reasons, order);
  const selected = visibleReasons.find((r) => r.id === selectedId);
  const valid = isDeliveryProblemValid(selected, notes);
  const label = (r: FailedDeliveryReason) =>
    deliveryProblemLabel(r, lang, (key) => String(t(key)));

  const dismiss = () => {
    if (!lock.current) onDismiss();
  };

  const submit = async () => {
    if (!confirming || !selected || !valid || lock.current) return;
    lock.current = true;
    setSubmitting(true);
    setError(null);
    try {
      const result = await onSubmit(selected.id, notes.trim() || undefined);
      if (result) setReimbursed(result);
    } catch (e: unknown) {
      setError(
        e instanceof Error && e.message
          ? e.message
          : String(t('agentDeliveryProblem.submitError'))
      );
    } finally {
      lock.current = false;
      setSubmitting(false);
    }
  };

  const cash = isCashAtDeliveryOrder(order);
  const cashOrder = order as CashAtDeliveryOrderLike;
  const amount = cash ? resolveMerchantCashAmount(cashOrder) : 0;
  const reimbursement =
    cashOrder.merchant_cash_paid_at && amount > 0
      ? t('agentDeliveryProblem.reimbursement', {
          amount: formatCashAmount(
            amount,
            order.currency || 'XAF',
            lang === 'fr'
          ),
        })
      : t('agentDeliveryProblem.reimbursementGeneric');

  if (reimbursed) {
    return (
      <View style={styles.scrim}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={dismiss}
          accessibilityRole="button"
          accessibilityLabel={String(t('agentDeliveryProblem.done'))}
        />
        <View
          accessibilityViewIsModal
          testID="delivery-problem-reimbursed"
          style={[
            styles.sheet,
            {
              backgroundColor: colors.surface,
              paddingBottom: Math.max(insets.bottom, 16),
              gap: 12,
            },
          ]}
        >
          <Text
            accessibilityRole="header"
            accessibilityLiveRegion="polite"
            style={[styles.title, { color: colors.text.primary }]}
          >
            {reimbursed.status === 'approved'
              ? t('agentDeliveryProblem.approvedCredited', {
                  amount: formatCashAmount(
                    reimbursed.amount,
                    reimbursed.currency,
                    lang === 'fr'
                  ),
                })
              : reimbursed.status === 'rejected'
                ? t('agentDeliveryProblem.rejectedResult')
                : t('agentDeliveryProblem.reimbursed', {
                    amount: formatCashAmount(
                      reimbursed.amount,
                      reimbursed.currency,
                      lang === 'fr'
                    ),
                  })}
          </Text>
          <Text style={{ color: colors.text.secondary }}>
            {t('agentDeliveryProblem.completed')}
          </Text>
          {!reimbursed.status || reimbursed.status === 'pending' ? (
            <Text style={{ color: colors.text.secondary }}>
              {t('agentDeliveryProblem.pendingReview')}
            </Text>
          ) : null}
          {reimbursed.status === 'rejected' && reimbursed.rejection_reason ? (
            <Text style={{ color: colors.text.secondary }}>
              {t('agentDeliveryProblem.rejectionReason', {
                reason: reimbursed.rejection_reason,
              })}
            </Text>
          ) : null}
          <Text style={{ color: colors.text.primary }}>
            {t('agentDeliveryProblem.returnItem')}
          </Text>
          <Pressable
            accessibilityRole="button"
            testID="delivery-problem-done"
            onPress={dismiss}
            style={[
              styles.done,
              {
                backgroundColor: colors.primary.main,
                borderRadius: borderRadius.md,
              },
            ]}
          >
            <Text style={{ color: '#FFFFFF', fontWeight: '600' }}>
              {t('agentDeliveryProblem.done')}
            </Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.scrim}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={dismiss}
        accessibilityRole="button"
        accessibilityLabel={String(t('agentDeliveryProblem.cancel'))}
      />
      <View
        accessibilityViewIsModal
        testID="agent-report-delivery-problem-sheet"
        style={[
          styles.sheet,
          {
            backgroundColor: colors.surface,
            paddingBottom: Math.max(insets.bottom, 16),
            maxHeight: height * 0.88,
          },
        ]}
      >
        <Text
          accessibilityRole="header"
          style={[styles.title, { color: colors.text.primary }]}
        >
          {t(
            confirming
              ? 'agentDeliveryProblem.confirmTitle'
              : 'agentDeliveryProblem.title'
          )}
        </Text>
        <Text style={{ color: colors.text.secondary, marginBottom: 12 }}>
          #{order.order_number}
        </Text>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: 12 }}
        >
          {!confirming ? (
            <>
              <Text style={[styles.heading, { color: colors.text.primary }]}>
                {t('agentDeliveryProblem.question')}
              </Text>
              {loading ? (
                <ActivityIndicator
                  style={{ margin: 20 }}
                  color={colors.primary.main}
                />
              ) : loadError ? (
                <View style={{ paddingVertical: 12 }}>
                  <Text style={{ color: colors.error.main }}>
                    {t('agentDeliveryProblem.loadError')}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    style={styles.link}
                    onPress={() => setAttempt((n) => n + 1)}
                  >
                    <Text style={{ color: colors.primary.main }}>
                      {t('agentDeliveryProblem.retry')}
                    </Text>
                  </Pressable>
                </View>
              ) : (
                visibleReasons.map((r) => {
                  const checked = r.id === selectedId;
                  return (
                    <Pressable
                      key={r.id}
                      testID={
                        'delivery-problem-reason-' + (r.reason_key ?? r.id)
                      }
                      accessibilityRole="radio"
                      accessibilityState={{ checked }}
                      aria-checked={checked}
                      onPress={() => setSelectedId(r.id)}
                      style={[
                        styles.reason,
                        {
                          borderRadius: borderRadius.sm,
                          borderColor: checked
                            ? colors.primary.main
                            : colors.divider,
                        },
                      ]}
                    >
                      <View
                        style={[
                          styles.radio,
                          {
                            borderColor: checked
                              ? colors.primary.main
                              : colors.text.secondary,
                          },
                        ]}
                      >
                        {checked ? (
                          <View
                            style={[
                              styles.radioDot,
                              { backgroundColor: colors.primary.main },
                            ]}
                          />
                        ) : null}
                      </View>
                      <Text
                        style={{
                          flex: 1,
                          color: colors.text.primary,
                          fontSize: 15,
                        }}
                      >
                        {label(r)}
                      </Text>
                    </Pressable>
                  );
                })
              )}
              {!loading && !loadError ? (
                <>
                  <Text
                    style={[
                      styles.heading,
                      { color: colors.text.primary, marginTop: 8 },
                    ]}
                  >
                    {t(
                      selected?.reason_key === 'other'
                        ? 'agentDeliveryProblem.notesRequired'
                        : 'agentDeliveryProblem.notesOptional'
                    )}
                  </Text>
                  <TextInput
                    testID="delivery-problem-notes"
                    accessibilityLabel={String(
                      t(
                        selected?.reason_key === 'other'
                          ? 'agentDeliveryProblem.notesRequired'
                          : 'agentDeliveryProblem.notesOptional'
                      )
                    )}
                    value={notes}
                    onChangeText={setNotes}
                    multiline
                    maxLength={1000}
                    style={[
                      styles.notes,
                      {
                        color: colors.text.primary,
                        borderColor: colors.divider,
                        borderRadius: borderRadius.sm,
                      },
                    ]}
                  />
                </>
              ) : null}
            </>
          ) : (
            <View style={{ gap: 12 }} testID="delivery-problem-confirmation">
              <Text style={{ color: colors.text.primary }}>
                <Text style={{ fontWeight: '600' }}>
                  {t('agentDeliveryProblem.reason')}{' '}
                </Text>
                {selected ? label(selected) : ''}
              </Text>
              {notes.trim() ? (
                <Text style={{ color: colors.text.primary }}>
                  <Text style={{ fontWeight: '600' }}>
                    {t('agentDeliveryProblem.note')}{' '}
                  </Text>
                  {notes.trim()}
                </Text>
              ) : null}
              <Text style={{ color: colors.text.secondary }}>
                {t('agentDeliveryProblem.confirmBody')}
              </Text>
              <Text style={{ color: colors.text.primary }}>
                {t('agentDeliveryProblem.returnItem')}
              </Text>
              {cash && cashOrder.merchant_cash_paid_at !== null ? (
                <Text style={{ color: colors.text.primary }}>
                  {reimbursement}
                </Text>
              ) : null}
              {error ? (
                <Text
                  accessibilityRole="alert"
                  style={{ color: colors.error.main }}
                >
                  {error}
                </Text>
              ) : null}
            </View>
          )}
        </ScrollView>
        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            testID="delivery-problem-back"
            disabled={submitting}
            onPress={() => {
              if (confirming) {
                setConfirming(false);
                setError(null);
              } else dismiss();
            }}
            style={styles.secondary}
          >
            <Text style={{ color: colors.text.secondary, fontWeight: '600' }}>
              {t(
                confirming
                  ? 'agentDeliveryProblem.back'
                  : 'agentDeliveryProblem.cancel'
              )}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            testID={
              confirming
                ? 'delivery-problem-confirm'
                : 'delivery-problem-continue'
            }
            accessibilityState={{ disabled: !valid || submitting || loading }}
            disabled={!valid || submitting || loading}
            onPress={() => (confirming ? void submit() : setConfirming(true))}
            style={[
              styles.primary,
              {
                backgroundColor: confirming
                  ? colors.error.main
                  : colors.primary.main,
                borderRadius: borderRadius.md,
                opacity: !valid || submitting || loading ? 0.5 : 1,
              },
            ]}
          >
            {submitting ? (
              <ActivityIndicator color={colors.primary.contrast} />
            ) : (
              <Text
                style={{
                  color: '#FFFFFF',
                  fontWeight: '600',
                  textAlign: 'center',
                }}
              >
                {t(
                  confirming
                    ? 'agentDeliveryProblem.confirm'
                    : 'agentDeliveryProblem.continue'
                )}
              </Text>
            )}
          </Pressable>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  link: {
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
  },
  scrim: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    paddingTop: 20,
    paddingHorizontal: 18,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
  },
  title: { fontSize: 20, fontWeight: '700', marginBottom: 4 },
  heading: { fontSize: 14, fontWeight: '600', marginBottom: 8 },
  reason: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 11,
    marginBottom: 8,
    minHeight: 44,
  },
  radio: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioDot: { width: 8, height: 8, borderRadius: 4 },
  notes: {
    borderWidth: 1,
    minHeight: 72,
    padding: 10,
    textAlignVertical: 'top',
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingTop: 8,
  },
  done: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  secondary: {
    minHeight: 48,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primary: {
    flex: 1,
    minHeight: 48,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

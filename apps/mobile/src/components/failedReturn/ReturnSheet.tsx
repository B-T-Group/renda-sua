import { useState } from 'react';
import {
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Button, Text, TextInput } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../contexts/ThemeContext';
import { agentApi } from '../../services/agentApi';
import type { Order } from '../../types/agent';
import type { FailedDeliveryReturn } from '../../types/failedDeliveryReturn';
import {
  fetchFailedDeliveryReturn,
  setFailedDeliveryReturn,
} from '../../hooks/useFailedDeliveryReturn';
import { orderItemImageUrl } from '../../utils/clientOrderListDisplay';
import {
  amountTakenBack,
  buildDisputeNote,
  canSendDispute,
  DISPUTE_CHOICES,
  earningsAtStake,
  returnAgentFirstName,
  type DisputeChoice,
} from '../../utils/failedDeliveryReturn';
import { formatMoney } from '../../utils/money';

export type ReturnSheetView = 'question' | 'dispute' | 'accepted' | 'disputed';

type Props = {
  visible: boolean;
  onDismiss: () => void;
  order: Pick<Order, 'id' | 'order_number' | 'order_items' | 'assigned_agent'>;
  ret: FailedDeliveryReturn;
  /** Where the sheet opens; the default is the question. */
  initialView?: ReturnSheetView;
  /** What was taken back, when opening straight on the "accepted" view. */
  initialShortfall?: number;
};

const CHOICE_KEY: Record<DisputeChoice, string> = {
  missing: 'failedReturn.seller.choiceMissing',
  damaged: 'failedReturn.seller.choiceDamaged',
  wrong: 'failedReturn.seller.choiceWrong',
};

/**
 * The seller's answer sheet: "Is the item back at your store?" with Accept, or a short
 * "What is wrong?" form. Both answers go straight to the backend and update the shared cache.
 */
export function ReturnSheet({
  visible,
  onDismiss,
  order,
  ret,
  initialView = 'question',
  initialShortfall = 0,
}: Props) {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius, shadows } = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [view, setView] = useState<ReturnSheetView>(initialView);
  const [choice, setChoice] = useState<DisputeChoice | null>(null);
  const [line, setLine] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [shortfall, setShortfall] = useState(initialShortfall);

  const number = ret.order_number || order.order_number;
  const agent = returnAgentFirstName(order);
  const money = formatMoney(ret.clawback_amount, ret.currency);
  const stake = earningsAtStake(ret);
  const lines = order.order_items ?? [];

  /** After a failed answer: if someone else already answered, show that state instead of a retry. */
  const recoverFromError = async () => {
    try {
      const latest = await fetchFailedDeliveryReturn(order.id, { force: true });
      if (latest && latest.state !== ret.state) {
        onDismiss();
        return;
      }
    } catch {
      // keep the retry message below
    }
    setFailed(true);
  };

  const accept = async () => {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    try {
      const res = await agentApi.failedDeliveryReturns.accept(order.id);
      setShortfall(res.clawback_shortfall ?? 0);
      setView('accepted');
      setFailedDeliveryReturn(order.id, { ...ret, state: res.state });
    } catch {
      await recoverFromError();
    } finally {
      setBusy(false);
    }
  };

  const dispute = async () => {
    if (busy || !canSendDispute(choice, line)) return;
    setBusy(true);
    setFailed(false);
    try {
      const res = await agentApi.failedDeliveryReturns.dispute(order.id, buildDisputeNote(choice, line));
      setView('disputed');
      setFailedDeliveryReturn(order.id, { ...ret, state: res.state });
    } catch {
      await recoverFromError();
    } finally {
      setBusy(false);
    }
  };

  const doneText = (() => {
    if (view === 'disputed') return t('failedReturn.seller.disputed');
    if (!stake) return t('failedReturn.seller.acceptedThanks');
    const taken = amountTakenBack(ret.clawback_amount, shortfall);
    if (taken <= 0) return t('failedReturn.seller.takenBackNone', { amount: money });
    return t(shortfall > 0 ? 'failedReturn.seller.takenBackShort' : 'failedReturn.seller.takenBack', {
      amount: formatMoney(taken, ret.currency),
    });
  })();

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onDismiss} statusBarTranslucent>
      <Pressable style={styles.scrim} onPress={busy ? undefined : onDismiss}>
        <Pressable
          onPress={(e) => e.stopPropagation()}
          style={[
            styles.sheet,
            shadows.md ?? {},
            {
              backgroundColor: colors.surface,
              borderTopLeftRadius: borderRadius.xl ?? 20,
              borderTopRightRadius: borderRadius.xl ?? 20,
              paddingBottom: Math.max(insets.bottom, spacing.md),
              maxHeight: height * 0.9,
            },
          ]}
        >
          <ScrollView contentContainerStyle={{ padding: spacing.md, gap: spacing.md }}>
            {view === 'question' ? (
              <>
                <Text variant="titleLarge" style={{ color: colors.text.primary, fontWeight: '700' }}>
                  {t('failedReturn.seller.questionTitle')}
                </Text>
                <Text variant="bodyMedium" style={{ color: colors.text.secondary }}>
                  {agent
                    ? t('failedReturn.seller.bodyAgent', { agent, number })
                    : t('failedReturn.seller.bodyNoAgent', { number })}
                </Text>
                <View style={{ gap: spacing.sm }}>
                  {lines.map((l) => {
                    const uri = orderItemImageUrl(l);
                    const name = (l.item?.name ?? l.item_name ?? '').trim();
                    return (
                      <View key={l.id} style={styles.itemRow}>
                        {uri ? (
                          <Image source={{ uri }} style={[styles.thumb, { backgroundColor: colors.divider }]} />
                        ) : (
                          <View style={[styles.thumb, styles.thumbEmpty, { backgroundColor: colors.divider }]}>
                            <MaterialCommunityIcons name="package-variant" size={20} color={colors.text.muted} />
                          </View>
                        )}
                        <Text style={[styles.itemName, { color: colors.text.primary }]} numberOfLines={2}>
                          {name}
                        </Text>
                        <Text style={{ color: colors.text.secondary }}>
                          {t('failedReturn.seller.quantity', { count: l.quantity })}
                        </Text>
                      </View>
                    );
                  })}
                </View>
                {stake ? (
                  <View
                    style={[
                      styles.earnings,
                      { backgroundColor: colors.accent.tint, borderRadius: borderRadius.md, padding: spacing.sm },
                    ]}
                  >
                    <Text variant="bodyMedium" style={{ color: colors.accent.text, fontWeight: '600' }}>
                      {t('failedReturn.seller.earnings', { amount: money })}
                    </Text>
                  </View>
                ) : null}
                {failed ? (
                  <Text variant="bodySmall" style={{ color: colors.error.main }}>
                    {t('failedReturn.seller.error')}
                  </Text>
                ) : null}
                <View style={{ gap: spacing.xs }}>
                  <Button
                    mode="contained"
                    onPress={() => void accept()}
                    loading={busy}
                    disabled={busy}
                    buttonColor={colors.primary.main}
                    textColor={colors.onDark}
                  >
                    {t('failedReturn.seller.accept')}
                  </Button>
                  <Button mode="outlined" onPress={() => setView('dispute')} disabled={busy} textColor={colors.primary.main}>
                    {t('failedReturn.seller.problem')}
                  </Button>
                </View>
              </>
            ) : null}

            {view === 'dispute' ? (
              <>
                <Text variant="titleLarge" style={{ color: colors.text.primary, fontWeight: '700' }}>
                  {t('failedReturn.seller.disputeTitle')}
                </Text>
                <View style={{ gap: spacing.xs }}>
                  {DISPUTE_CHOICES.map((c) => {
                    const on = choice === c;
                    return (
                      <Pressable
                        key={c}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: on }}
                        onPress={() => setChoice(c)}
                        style={[
                          styles.choice,
                          {
                            borderColor: on ? colors.primary.main : colors.divider,
                            backgroundColor: on ? colors.primary.hover : colors.surface,
                            borderRadius: borderRadius.md,
                          },
                        ]}
                      >
                        <MaterialCommunityIcons
                          name={on ? 'radiobox-marked' : 'radiobox-blank'}
                          size={22}
                          color={on ? colors.primary.main : colors.text.muted}
                        />
                        <Text style={{ color: colors.text.primary, flex: 1 }}>{t(CHOICE_KEY[c])}</Text>
                      </Pressable>
                    );
                  })}
                </View>
                <TextInput
                  mode="outlined"
                  value={line}
                  onChangeText={setLine}
                  placeholder={t('failedReturn.seller.detailPlaceholder')}
                  disabled={busy}
                  maxLength={300}
                />
                {failed ? (
                  <Text variant="bodySmall" style={{ color: colors.error.main }}>
                    {t('failedReturn.seller.error')}
                  </Text>
                ) : null}
                <View style={{ gap: spacing.xs }}>
                  <Button
                    mode="contained"
                    onPress={() => void dispute()}
                    loading={busy}
                    disabled={busy || !canSendDispute(choice, line)}
                    buttonColor={colors.primary.main}
                    textColor={colors.onDark}
                  >
                    {t('failedReturn.seller.send')}
                  </Button>
                  <Button mode="text" onPress={() => setView('question')} disabled={busy}>
                    {t('failedReturn.seller.back')}
                  </Button>
                </View>
              </>
            ) : null}

            {view === 'accepted' || view === 'disputed' ? (
              <>
                <View style={styles.doneIcon}>
                  <MaterialCommunityIcons name="check-circle" size={44} color={colors.cta.main} />
                </View>
                <Text
                  variant="titleMedium"
                  style={{ color: colors.text.primary, fontWeight: '700', textAlign: 'center' }}
                >
                  {doneText}
                </Text>
                <Button mode="contained" onPress={onDismiss} buttonColor={colors.primary.main} textColor={colors.onDark}>
                  {t('failedReturn.seller.done')}
                </Button>
              </>
            ) : null}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: { paddingTop: 8 },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  thumb: { width: 44, height: 44, borderRadius: 8 },
  thumbEmpty: { alignItems: 'center', justifyContent: 'center' },
  itemName: { flex: 1, minWidth: 0 },
  earnings: {},
  choice: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 12 },
  doneIcon: { alignItems: 'center' },
});

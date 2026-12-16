import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Text, TextInput } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../contexts/ThemeContext';
import { agentApi } from '../../services/agentApi';
import type { Order } from '../../types/agent';
import type { FailedDeliveryReturn } from '../../types/failedDeliveryReturn';
import {
  afterHandover,
  agentReturnKind,
  canSendHandover,
  returnStoreAddress,
  returnStoreName,
} from '../../utils/failedDeliveryReturn';
import {
  fetchFailedDeliveryReturn,
  setFailedDeliveryReturn,
} from '../../hooks/useFailedDeliveryReturn';
import { NoticeBanner } from '../common/NoticeBanner';

type Props = {
  order: Pick<Order, 'id' | 'business' | 'business_location'>;
  ret: FailedDeliveryReturn;
};

/**
 * The agent's "I brought it back" card on a failed order. One screen, one main button:
 * the store is the default; a hub is a quiet second choice that asks for the hub's name.
 */
export function AgentReturnCard({ order, ret }: Props) {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius, shadows } = useTheme();
  const kind = agentReturnKind(ret);
  const [destination, setDestination] = useState<'store' | 'hub'>('store');
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [noteOpen, setNoteOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  const store = returnStoreName(order);
  const address = returnStoreAddress(order);
  const hub = ret.handover_reference?.trim() || '';

  if (kind === 'none') return null;

  if (kind === 'waiting_store') {
    return (
      <NoticeBanner
        tone="info"
        icon="clock-outline"
        message={
          store
            ? t('failedReturn.agent.waiting', { store })
            : t('failedReturn.agent.waitingNoStore')
        }
        style={{ marginBottom: spacing.md }}
      />
    );
  }
  if (kind === 'at_hub') {
    return (
      <NoticeBanner
        tone="info"
        icon="package-variant-closed"
        message={
          store
            ? t('failedReturn.agent.atHub', { hub, store })
            : t('failedReturn.agent.atHubNoStore', { hub })
        }
        style={{ marginBottom: spacing.md }}
      />
    );
  }
  if (kind === 'checking') {
    return (
      <NoticeBanner
        tone="info"
        icon="shield-search"
        message={t('failedReturn.agent.checking')}
        style={{ marginBottom: spacing.md }}
      />
    );
  }

  const submit = async () => {
    if (saving || !canSendHandover(destination, reference)) return;
    setSaving(true);
    setFailed(false);
    try {
      const res = await agentApi.failedDeliveryReturns.handover(order.id, {
        destination,
        ...(destination === 'hub' ? { reference: reference.trim() } : {}),
        ...(note.trim() ? { note: note.trim() } : {}),
      });
      setFailedDeliveryReturn(order.id, afterHandover(ret, destination, reference, res.state));
    } catch {
      setFailed(true);
      // If the state moved on meanwhile (store or ops already answered), the card follows it.
      void fetchFailedDeliveryReturn(order.id, { force: true }).catch(() => undefined);
    } finally {
      setSaving(false);
    }
  };

  const toHub = destination === 'hub';
  return (
    <View
      style={[
        styles.card,
        shadows.sm,
        {
          backgroundColor: colors.surface,
          borderRadius: borderRadius.md,
          borderLeftColor: colors.primary.main,
          padding: spacing.md,
          marginBottom: spacing.md,
          gap: spacing.sm,
        },
      ]}
    >
      <Text variant="titleMedium" style={{ color: colors.text.primary, fontWeight: '700' }}>
        {store
          ? t('failedReturn.agent.title', { store })
          : t('failedReturn.agent.titleNoStore')}
      </Text>
      {!toHub ? (
        <Text variant="bodyMedium" style={{ color: colors.text.secondary }}>
          {address
            ? t('failedReturn.agent.lead', { address })
            : t('failedReturn.agent.leadNoAddress')}
        </Text>
      ) : (
        <TextInput
          mode="outlined"
          value={reference}
          onChangeText={setReference}
          label={t('failedReturn.agent.hubLabel')}
          placeholder={t('failedReturn.agent.hubPlaceholder')}
          disabled={saving}
          autoFocus
          maxLength={120}
        />
      )}
      {noteOpen ? (
        <TextInput
          mode="outlined"
          value={note}
          onChangeText={setNote}
          label={t('failedReturn.agent.notePlaceholder')}
          disabled={saving}
          maxLength={300}
        />
      ) : (
        <Button compact mode="text" onPress={() => setNoteOpen(true)} style={styles.link} disabled={saving}>
          {t('failedReturn.agent.addNote')}
        </Button>
      )}
      {failed ? (
        <Text variant="bodySmall" style={{ color: colors.error.main }}>
          {t('failedReturn.agent.error')}
        </Text>
      ) : null}
      <Button
        mode="contained"
        onPress={() => void submit()}
        loading={saving}
        disabled={saving || !canSendHandover(destination, reference)}
        buttonColor={colors.primary.main}
        textColor={colors.onDark}
      >
        {toHub ? t('failedReturn.agent.hubConfirm') : t('failedReturn.agent.confirm')}
      </Button>
      <Button
        compact
        mode="text"
        onPress={() => setDestination(toHub ? 'store' : 'hub')}
        disabled={saving}
        style={styles.link}
      >
        {toHub ? t('failedReturn.agent.storeInstead') : t('failedReturn.agent.hubInstead')}
      </Button>
      <Text variant="bodySmall" style={{ color: colors.text.muted }}>
        {t('failedReturn.agent.supportHint', { report: t('agentOrder.more.reportIssue') })}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderLeftWidth: 4 },
  link: { alignSelf: 'flex-start' },
});

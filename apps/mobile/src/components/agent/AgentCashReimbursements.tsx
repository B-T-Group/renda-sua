import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../contexts/ThemeContext';
import {
  agentCashReimbursementsApi,
  type AgentCashReimbursement,
} from '../../services/agentCashReimbursementsApi';
import { formatCashAmount } from '../../utils/cashAtDelivery';

const STATUS_COLORS = {
  pending: '#7A5200',
  approved: '#0B7A3B',
  rejected: '#B42318',
} as const;

export function useReimbursementStatusLabel() {
  const { t } = useTranslation();
  return (status: AgentCashReimbursement['status']) =>
    status === 'approved'
      ? String(t('agentCashReimbursements.status.approved', 'Approved, credited to your wallet'))
      : status === 'rejected'
        ? String(t('agentCashReimbursements.status.rejected', 'Rejected'))
        : String(t('agentCashReimbursements.status.pending', 'Pending review by Rendasua'));
}

/** Status of the agent's cash refund for one failed pay-on-delivery order. */
export function AgentCashReimbursementStatusCard({
  orderId,
  refreshKey,
  enabled = true,
}: {
  orderId: string;
  refreshKey?: unknown;
  /** Only failed pay-on-delivery orders can have a refund, so others make no request. */
  enabled?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const { colors, borderRadius } = useTheme();
  const isFr = (i18n.language || 'fr').toLowerCase().startsWith('fr');
  const label = useReimbursementStatusLabel();
  const [row, setRow] = useState<AgentCashReimbursement | null>(null);

  useEffect(() => {
    if (!enabled) {
      setRow(null);
      return;
    }
    let active = true;
    agentCashReimbursementsApi
      .forOrder(orderId)
      .then((res) => {
        if (active) setRow(res?.data ?? null);
      })
      .catch(() => {
        if (active) setRow(null);
      });
    return () => {
      active = false;
    };
  }, [orderId, refreshKey, enabled]);

  if (!row) return null;
  const color = STATUS_COLORS[row.status] ?? STATUS_COLORS.pending;
  return (
    <View
      testID="agent-cash-reimbursement-status"
      style={[styles.card, { borderColor: color, borderRadius: borderRadius.md, backgroundColor: colors.surface }]}
    >
      <View style={styles.row}>
        <Ionicons name="wallet-outline" size={18} color={color} />
        <Text style={[styles.title, { color: colors.text.primary }]}>
          {t('agentCashReimbursements.orderTitle', 'Cash refund of {{amount}}', {
            amount: formatCashAmount(row.amount, row.currency, isFr),
          })}
        </Text>
      </View>
      <Text style={[styles.status, { color }]}>{label(row.status)}</Text>
      {row.status === 'rejected' && row.rejection_reason ? (
        <Text style={{ color: colors.text.secondary }}>
          {t('agentDeliveryProblem.rejectionReason', { reason: row.rejection_reason })}
        </Text>
      ) : null}
    </View>
  );
}

/** The agent's cash refunds and their review status, shown with the cash ledger. */
export function AgentCashReimbursementsList() {
  const { t, i18n } = useTranslation();
  const { colors, borderRadius } = useTheme();
  const isFr = (i18n.language || 'fr').toLowerCase().startsWith('fr');
  const label = useReimbursementStatusLabel();
  const [rows, setRows] = useState<AgentCashReimbursement[]>([]);

  useEffect(() => {
    let active = true;
    agentCashReimbursementsApi
      .list()
      .then((res) => {
        if (active) setRows(res?.data ?? []);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  if (rows.length === 0) return null;
  return (
    <View
      testID="agent-cash-reimbursements-list"
      style={[styles.card, { borderColor: colors.border, borderRadius: borderRadius.md, backgroundColor: colors.surface }]}
    >
      <Text style={[styles.title, { color: colors.text.primary }]}>
        {t('agentCashReimbursements.listTitle', 'Cash refunds for failed deliveries')}
      </Text>
      {rows.slice(0, 10).map((row) => {
        const color = STATUS_COLORS[row.status] ?? STATUS_COLORS.pending;
        return (
          <View key={row.id} style={styles.item}>
            <View style={styles.rowBetween}>
              <Text style={{ color: colors.text.primary }}>
                {row.order_number ? `#${row.order_number} · ` : ''}
                {formatCashAmount(row.amount, row.currency, isFr)}
              </Text>
              <Text style={[styles.status, { color }]}>{label(row.status)}</Text>
            </View>
            {row.status === 'rejected' && row.rejection_reason ? (
              <Text style={{ color: colors.text.secondary }}>
                {t('agentDeliveryProblem.rejectionReason', { reason: row.rejection_reason })}
              </Text>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, padding: 12, gap: 6, marginVertical: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  item: { gap: 2, paddingVertical: 4 },
  title: { fontSize: 15, fontWeight: '600' },
  status: { fontSize: 14, fontWeight: '600' },
});

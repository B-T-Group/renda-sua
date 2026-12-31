import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { agentApi, type AgentCashLedgerResponse } from '../../services/agentApi';
import { formatCashAmount } from '../../utils/cashAtDelivery';

export const AgentCashLedgerCard: React.FC = () => {
  const { i18n } = useTranslation();
  const isFr = (i18n.language || 'fr').toLowerCase().startsWith('fr');
  const [data, setData] = useState<AgentCashLedgerResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    agentApi.orders
      .getAgentCashLedger(undefined, 10)
      .then((res) => {
        if (active) setData(res);
      })
      .catch(() => {
        // Non-blocking: agent earnings screen still renders normally.
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (!loading && !data?.is_internal) return null;
  if (loading) return null;

  return (
    <View style={styles.card} testID="agent-cash-ledger-card">
      <View style={styles.headerRow}>
        <Ionicons name="cash-outline" size={20} color="#0A4FB5" />
        <Text style={styles.title}>
          {isFr ? 'Solde espèces à reverser à Rendasua' : 'Cash owed to Rendasua'}
        </Text>
      </View>

      {loading ? (
        <ActivityIndicator size="small" color="#0A4FB5" />
      ) : !data || data.balances.length === 0 ? (
        <Text style={styles.emptyText}>
          {isFr
            ? 'Aucun solde espèces en cours.'
            : 'No outstanding Cash at Delivery balance.'}
        </Text>
      ) : (
        <View style={styles.list}>
          {data.balances.map((b) => (
            <View key={b.currency} style={styles.balanceRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.balanceAmount}>
                  {b.owed_balance < 0
                    ? isFr
                      ? `Rendasua vous doit ${formatCashAmount(b.reimbursement_due, b.currency, true)}`
                      : `Rendasua owes you ${formatCashAmount(b.reimbursement_due, b.currency, false)}`
                    : formatCashAmount(b.owed_balance, b.currency, isFr)}
                </Text>
                <Text style={styles.limitText}>
                  {isFr
                    ? `Plafond\u00A0: ${formatCashAmount(b.owed_limit, b.currency, true)}`
                    : `Limit: ${formatCashAmount(b.owed_limit, b.currency, false)}`}
                </Text>
              </View>
              {b.blocked ? (
                <View style={styles.blockedPill}>
                  <Text style={styles.blockedPillText}>
                    {isFr ? 'Plafond atteint' : 'Limit reached'}
                  </Text>
                </View>
              ) : null}
            </View>
          ))}
          {data.entries.slice(0, 5).map((e) => (
            <View key={e.id} style={styles.entryRow}>
              <Text style={styles.entryLabel} numberOfLines={1}>
                {e.order?.order_number
                  ? `#${e.order.order_number}`
                  : e.entry_type === 'remittance_received'
                    ? isFr
                      ? 'Versement reçu'
                      : 'Remittance received'
                    : e.entry_type === 'refusal_reimbursement'
                      ? isFr
                        ? 'Remboursement refus'
                        : 'Refusal coverage'
                      : e.entry_type}
              </Text>
              <Text
                style={[
                  styles.entryAmt,
                  e.amount < 0 ? styles.entryCredit : styles.entryDebit,
                ]}
              >
                {e.amount > 0 ? '+' : ''}
                {formatCashAmount(e.amount, e.currency, isFr)}
              </Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderColor: '#DBEAFE',
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    marginVertical: 10,
    gap: 8,
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontSize: 15, fontWeight: '700', color: '#1E3A8A' },
  emptyText: { fontSize: 13, color: '#6B7280' },
  list: { gap: 8 },
  balanceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E5E7EB',
  },
  balanceAmount: { fontSize: 18, fontWeight: '700', color: '#111827' },
  limitText: { fontSize: 12, color: '#6B7280', marginTop: 2 },
  blockedPill: {
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  blockedPillText: { color: '#991B1B', fontSize: 12, fontWeight: '700' },
  entryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 2,
  },
  entryLabel: { fontSize: 13, color: '#374151', flex: 1, marginRight: 8 },
  entryAmt: { fontSize: 13, fontWeight: '600' },
  entryDebit: { color: '#B45309' },
  entryCredit: { color: '#047857' },
});

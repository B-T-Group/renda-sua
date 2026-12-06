import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTranslation } from 'react-i18next';
import { StatusPill } from '../common/StatusPill';
import { useTheme } from '../../contexts/ThemeContext';
import { buildAgentOrderKeyFacts, type KeyFactRow, type OrderLike } from '../../orders/model';

type Props = {
  order: OrderLike;
  statusLabel: string;
  statusColor: string;
  /** Small secondary line under the number, e.g. "Placed on … · 3.2 km". */
  meta?: string | null;
};

const TICK_MS = 30_000;

function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), TICK_MS);
    return () => clearInterval(id);
  }, []);
  return now;
}

/**
 * Top-of-screen summary for agents: order number to read out at pickup,
 * then "Pick up by" and "Deliver by". These facts are shown only here.
 */
export function AgentOrderKeyFacts({ order, statusLabel, statusColor, meta }: Props) {
  const { t, i18n } = useTranslation();
  const { colors, spacing, borderRadius } = useTheme();
  const now = useNow();
  const facts = useMemo(
    () =>
      buildAgentOrderKeyFacts(order, now, i18n.language, (key, defaultValue, options) =>
        String(t(key, { defaultValue, ...(options ?? {}) }))
      ),
    [order, now, i18n.language, t]
  );

  const toneColor = (row: KeyFactRow) =>
    row.tone === 'late'
      ? colors.error.main
      : row.tone === 'soon'
        ? colors.warning.dark
        : row.tone === 'done'
          ? colors.success.main
          : colors.text.primary;

  return (
    <View
      testID="agent-order-key-facts"
      style={[
        styles.card,
        {
          backgroundColor: colors.surface,
          borderColor: colors.divider,
          borderRadius: borderRadius.md,
          padding: spacing.md,
          marginBottom: spacing.md,
        },
      ]}
    >
      <View style={[styles.topRow, { gap: spacing.sm }]}>
        <View style={styles.numberBlock}>
          <Text variant="labelMedium" style={{ color: colors.text.secondary }}>
            {t('agentOrder.keyFacts.orderNumber', 'Order number')}
          </Text>
          <Text
            variant="headlineMedium"
            selectable
            accessibilityLabel={t('agentOrder.keyFacts.orderNumberA11y', 'Order number {{number}}', {
              number: facts.orderNumber,
            })}
            style={[styles.number, { color: colors.primary.main }]}
          >
            #{facts.orderNumber}
          </Text>
        </View>
        <StatusPill
          compact
          label={statusLabel}
          backgroundColor={statusColor + '28'}
          borderColor={statusColor + '55'}
          textColor={colors.text.primary}
        />
      </View>
      {meta ? (
        <Text variant="bodySmall" style={{ color: colors.text.secondary, marginTop: 2 }}>
          {meta}
        </Text>
      ) : null}

      {facts.rows.length > 0 ? (
        <View style={[styles.rows, { borderTopColor: colors.divider, marginTop: spacing.sm, paddingTop: spacing.sm, gap: spacing.sm }]}>
          {facts.rows.map((row) => {
            const tone = toneColor(row);
            const icon =
              row.tone === 'done'
                ? 'check-circle'
                : row.tone === 'late'
                  ? 'alert-circle'
                  : row.id === 'pickup'
                    ? 'store-clock-outline'
                    : 'map-marker-check-outline';
            return (
              <View key={row.id} testID={`agent-order-key-fact-${row.id}`} style={[styles.row, { gap: spacing.sm }]}>
                <MaterialCommunityIcons
                  name={icon}
                  size={22}
                  color={row.tone === 'neutral' ? colors.primary.main : tone}
                />
                <View style={styles.rowBody}>
                  <Text variant="labelLarge" style={{ color: row.tone === 'done' ? tone : colors.text.secondary }}>
                    {row.label}
                  </Text>
                  {row.value ? (
                    <Text variant="titleMedium" style={[styles.value, { color: colors.text.primary }]}>
                      {row.value}
                    </Text>
                  ) : null}
                  {row.detail ? (
                    <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
                      {row.detail}
                    </Text>
                  ) : null}
                </View>
                {row.hint ? (
                  <View
                    style={[
                      styles.hint,
                      {
                        backgroundColor: tone + '1A',
                        borderColor: tone + '55',
                        borderRadius: borderRadius.sm,
                      },
                    ]}
                  >
                    <Text variant="labelMedium" style={[styles.hintText, { color: tone }]}>
                      {row.hint}
                    </Text>
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1 },
  topRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  numberBlock: { flex: 1, minWidth: 0 },
  number: { fontWeight: '800', letterSpacing: 0.5 },
  rows: { borderTopWidth: StyleSheet.hairlineWidth },
  row: { flexDirection: 'row', alignItems: 'center' },
  rowBody: { flex: 1, minWidth: 0 },
  value: { fontWeight: '700' },
  hint: { borderWidth: 1, paddingHorizontal: 8, paddingVertical: 3 },
  hintText: { fontWeight: '700' },
});

import { View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../contexts/ThemeContext';
import { SectionCard } from '../common/SectionCard';
import { EatInIllustration } from '../illustrations/EatInIllustration';
import { tableCore, type ClientTableState } from '../../utils/orderTable';

/** "Eat in" pill (gold, fork and knife). Client and business order headers. */
export function EatInChip({ table }: { table?: string | null }) {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const label = table
    ? t('orders.eatIn.chipWithTable', 'Eat in · Table {{table}}', { table: tableCore(table) })
    : t('orders.eatIn.eatIn', 'Eat in');
  return (
    <View
      testID="eat-in-chip"
      accessibilityRole="text"
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.xxs,
        alignSelf: 'flex-start',
        paddingHorizontal: spacing.sm,
        paddingVertical: 3,
        borderRadius: 999,
        backgroundColor: colors.accent.tint,
        borderWidth: 1,
        borderColor: colors.accent.main,
      }}
    >
      <MaterialCommunityIcons name="silverware-fork-knife" size={14} color={colors.accent.text} />
      <Text variant="labelMedium" style={{ color: colors.accent.text, fontWeight: '700' }}>
        {label}
      </Text>
    </View>
  );
}

/**
 * Customer's table on an eat-in order.
 * - assigned: big blue card "Table 5" with what to do on arrival.
 * - awaiting_confirm / at_arrival: dashed placeholder saying when it comes.
 */
export function ClientTableCard({
  state,
  table,
  businessName,
  showArrivalHint = true,
  marginBottom,
}: {
  state: ClientTableState;
  table: string | null;
  businessName?: string | null;
  showArrivalHint?: boolean;
  marginBottom?: number;
}) {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius } = useTheme();
  if (state === 'assigned' && table) {
    const core = tableCore(table);
    const business = businessName?.trim();
    return (
      <View
        testID="client-table-card"
        accessibilityLabel={t('orders.eatInTable.value', 'Table: {{table}}', { table: core })}
        style={{
          marginBottom: marginBottom ?? spacing.xs,
          padding: spacing.md,
          borderRadius: borderRadius.md,
          backgroundColor: colors.primary.main,
          gap: spacing.sm,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <View
            style={{
              width: 52,
              height: 52,
              borderRadius: 14,
              backgroundColor: colors.accent.main,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <MaterialCommunityIcons name="table-chair" size={30} color={colors.accent.ink} />
          </View>
          <View style={{ flex: 1 }}>
            <Text
              variant="labelSmall"
              style={{ color: colors.primary.contrast, opacity: 0.8, letterSpacing: 1, fontWeight: '700' }}
            >
              {t('orders.eatInTable.clientTitle', 'Your table').toUpperCase()}
            </Text>
            <Text
              testID="order-table-value"
              numberOfLines={2}
              style={{ color: colors.primary.contrast, fontSize: 30, lineHeight: 36, fontWeight: '800' }}
            >
              {t('orders.eatInTable.tableName', 'Table {{table}}', { table: core })}
            </Text>
          </View>
        </View>
        {showArrivalHint ? (
          <Text variant="bodyMedium" style={{ color: colors.primary.contrast }}>
            {business
              ? t(
                  'orders.eatInTable.arrivalHint',
                  'When you arrive at {{business}}, sit at Table {{table}}. Show this screen if anyone asks.',
                  { business, table: core }
                )
              : t(
                  'orders.eatInTable.arrivalHintNoName',
                  'When you arrive, sit at Table {{table}}. Show this screen if anyone asks.',
                  { table: core }
                )}
          </Text>
        ) : null}
      </View>
    );
  }
  return (
    <View
      testID="client-table-card"
      style={{
        marginBottom: marginBottom ?? spacing.xs,
        padding: spacing.md,
        borderRadius: borderRadius.md,
        borderWidth: 1.5,
        borderStyle: 'dashed',
        borderColor: colors.borderStrong,
        backgroundColor: colors.surface,
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.md,
      }}
    >
      <MaterialCommunityIcons name="table-chair" size={30} color={colors.text.secondary} />
      <View style={{ flex: 1 }}>
        <Text variant="labelMedium" style={{ color: colors.text.secondary, fontWeight: '700' }}>
          {t('orders.eatInTable.clientTitle', 'Your table')}
        </Text>
        <Text testID="order-table-value" variant="titleMedium" style={{ color: colors.text.primary, fontWeight: '700' }}>
          {t('orders.eatInTable.notAssigned', 'Not assigned yet')}
        </Text>
        <Text variant="bodySmall" style={{ color: colors.text.secondary, marginTop: 2 }}>
          {state === 'awaiting_confirm'
            ? t(
                'orders.eatInTable.assignedOnConfirm',
                'Your table will be assigned when the restaurant confirms.'
              )
            : t(
                'orders.eatInTable.atArrival',
                'The restaurant will show you a table when you arrive.'
              )}
        </Text>
      </View>
    </View>
  );
}

/**
 * Business order details: the table (or "No table yet") with Assign / Change
 * when allowed, and what to do with it.
 */
export function OrderTableCard({
  role,
  table,
  canEdit = false,
  onEdit,
  hint,
  marginBottom,
}: {
  role: 'client' | 'business';
  table: string | null;
  canEdit?: boolean;
  onEdit?: () => void;
  /** Business: one line under the table ("Serve it at Table 5, then mark it ready."). */
  hint?: string | null;
  marginBottom?: number;
}) {
  const { t } = useTranslation();
  const { colors, spacing, typography } = useTheme();
  const title =
    role === 'client'
      ? t('orders.eatInTable.clientTitle', 'Your table')
      : t('orders.eatInTable.title', 'Table');
  const shown = table ? t('orders.eatInTable.tableName', 'Table {{table}}', { table: tableCore(table) }) : null;
  return (
    <SectionCard title={title} style={{ marginBottom: marginBottom ?? spacing.xs }}>
      <View
        style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}
        accessibilityLabel={
          table
            ? t('orders.eatInTable.value', 'Table: {{table}}', { table: tableCore(table) })
            : t('orders.eatInTable.none', 'No table yet')
        }
      >
        <EatInIllustration size={44} />
        <Text
          testID="order-table-value"
          numberOfLines={2}
          style={[
            table ? typography.h3 : typography.body,
            {
              flex: 1,
              fontWeight: table ? '700' : '400',
              color: table ? colors.text.primary : colors.text.secondary,
            },
          ]}
        >
          {shown ?? t('orders.eatInTable.none', 'No table yet')}
        </Text>
      </View>
      {hint ? (
        <Text variant="bodyMedium" style={{ color: colors.text.secondary, marginTop: spacing.sm }}>
          {hint}
        </Text>
      ) : null}
      {role === 'business' && canEdit && onEdit ? (
        <Button
          testID="order-table-edit"
          mode={table ? 'outlined' : 'contained'}
          icon={table ? 'pencil-outline' : 'table-chair'}
          onPress={onEdit}
          style={{ marginTop: spacing.sm, minHeight: 44, justifyContent: 'center' }}
        >
          {table
            ? t('orders.eatInTable.change', 'Change table')
            : t('orders.eatInTable.assign', 'Assign table')}
        </Button>
      ) : null}
    </SectionCard>
  );
}

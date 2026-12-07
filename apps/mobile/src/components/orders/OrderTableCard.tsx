import { View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../contexts/ThemeContext';
import { SectionCard } from '../common/SectionCard';
import { EatInIllustration } from '../illustrations/EatInIllustration';

/**
 * Eat-in table on order details. Client: read-only "Your table". Business:
 * shows the table (or "No table yet") with Assign / Change when allowed.
 */
export function OrderTableCard({
  role,
  table,
  canEdit = false,
  onEdit,
  marginBottom,
}: {
  role: 'client' | 'business';
  table: string | null;
  canEdit?: boolean;
  onEdit?: () => void;
  marginBottom?: number;
}) {
  const { t } = useTranslation();
  const { colors, spacing, typography } = useTheme();
  const title =
    role === 'client'
      ? t('orders.eatInTable.clientTitle', 'Your table')
      : t('orders.eatInTable.title', 'Table');
  return (
    <SectionCard title={title} style={{ marginBottom: marginBottom ?? spacing.xs }}>
      <View
        style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}
        accessibilityLabel={
          table
            ? t('orders.eatInTable.value', 'Table: {{table}}', { table })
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
          {table ?? t('orders.eatInTable.none', 'No table yet')}
        </Text>
      </View>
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

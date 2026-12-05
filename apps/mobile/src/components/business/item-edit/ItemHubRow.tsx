import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Text } from 'react-native-paper';
import { useTheme } from '@/contexts/ThemeContext';

type Props = {
  icon: string;
  title: string;
  summary: string;
  onPress: () => void;
  /** Small pill on the right, e.g. "1 low". */
  badge?: { label: string; tone: 'error' | 'warning' } | null;
  /** Missing for publishing: amber tint and a "To do" pill. */
  todoLabel?: string | null;
  /** Tablet: the row whose editor is open on the right. */
  selected?: boolean;
  /** Extra content under the summary (photo thumbnails). */
  children?: ReactNode;
  testID?: string;
};

export function ItemHubRow({
  icon,
  title,
  summary,
  onPress,
  badge,
  todoLabel,
  selected = false,
  children,
  testID,
}: Props) {
  const { colors, spacing, borderRadius, shadows } = useTheme();
  const todo = Boolean(todoLabel);
  const tone = badge ? (badge.tone === 'error' ? colors.error.main : colors.warning.main) : null;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${summary}`}
      accessibilityState={{ selected }}
      testID={testID}
      style={({ pressed }) => [
        styles.row,
        shadows.sm,
        {
          backgroundColor: todo ? colors.warningTint : colors.surface,
          borderRadius: borderRadius.card,
          padding: spacing.md,
          marginBottom: spacing.sm,
          borderWidth: selected ? 2 : StyleSheet.hairlineWidth,
          borderColor: selected ? colors.primary.main : todo ? colors.warning.main + '55' : colors.divider,
          opacity: pressed ? 0.85 : 1,
        },
      ]}
    >
      <View
        style={[
          styles.icon,
          { backgroundColor: todo ? colors.surface : colors.primaryTint, borderRadius: borderRadius.md },
        ]}
      >
        <MaterialCommunityIcons
          name={icon as never}
          size={22}
          color={todo ? colors.warning.main : colors.primary.main}
        />
      </View>
      <View style={styles.body}>
        <Text variant="titleMedium" style={{ color: colors.text.primary, fontWeight: '700' }}>
          {title}
        </Text>
        <Text variant="bodyMedium" style={{ color: colors.text.secondary }} numberOfLines={2}>
          {summary}
        </Text>
        {children}
      </View>
      {todo ? (
        <View style={[styles.pill, { backgroundColor: colors.warning.main }]}>
          <Text variant="labelSmall" style={{ color: colors.onDark, fontWeight: '700' }}>
            {todoLabel}
          </Text>
        </View>
      ) : badge && tone ? (
        <View style={[styles.pill, { backgroundColor: tone + '18' }]}>
          <Text variant="labelSmall" style={{ color: tone, fontWeight: '700' }}>
            {badge.label}
          </Text>
        </View>
      ) : null}
      <MaterialCommunityIcons name="chevron-right" size={22} color={colors.text.secondary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  icon: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, minWidth: 0, gap: 2 },
  pill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
});

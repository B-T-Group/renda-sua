import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Button, Text } from 'react-native-paper';
import { useTheme } from '@/contexts/ThemeContext';
import type { ItemReadiness, ReadinessKey } from '@/utils/items/itemReadiness';
import { readinessLabel } from './itemEditCopy';

type Props = {
  readiness: ItemReadiness;
  busy?: boolean;
  onPublish: () => void;
  onOpen: (key: ReadinessKey) => void;
};

/** Draft items: what is left before customers can see it, and Publish. */
export function ItemReadinessCard({ readiness, busy = false, onPublish, onOpen }: Props) {
  const { t } = useTranslation();
  const { colors, spacing, borderRadius, shadows } = useTheme();
  return (
    <View
      testID="item-readiness"
      style={[
        shadows.sm,
        { backgroundColor: colors.surface, borderRadius: borderRadius.card, padding: spacing.md, marginBottom: spacing.md },
      ]}
    >
      <View style={styles.head}>
        <Text variant="titleMedium" style={{ fontWeight: '700', color: colors.text.primary, flex: 1 }}>
          {t('business.itemEdit.readiness.title', 'Finish to start selling')}
        </Text>
        <Text variant="labelLarge" style={{ color: colors.primary.main, fontWeight: '700', marginLeft: spacing.sm }} testID="item-readiness-count">
          {t('business.itemEdit.readiness.count', '{{done}} of {{total}}', {
            done: readiness.doneCount,
            total: readiness.total,
          })}
        </Text>
      </View>
      <View style={[styles.bar, { backgroundColor: colors.divider, marginVertical: spacing.sm }]}>
        <View
          style={[
            styles.barFill,
            { backgroundColor: colors.primary.main, width: `${(readiness.doneCount / readiness.total) * 100}%` },
          ]}
        />
      </View>
      {readiness.steps.map((step) => (
        <Pressable
          key={step.key}
          onPress={() => onOpen(step.key)}
          accessibilityRole="button"
          style={styles.step}
          testID={`item-readiness-${step.key}`}
        >
          <MaterialCommunityIcons
            name={step.done ? 'check-circle' : 'circle-outline'}
            size={20}
            color={step.done ? colors.success.main : colors.warning.main}
          />
          <Text variant="bodyMedium" style={{ flex: 1, color: step.done ? colors.text.secondary : colors.text.primary }}>
            {readinessLabel(t, step.key)}
          </Text>
          {!step.done ? (
            <MaterialCommunityIcons name="chevron-right" size={18} color={colors.text.secondary} />
          ) : null}
        </Pressable>
      ))}
      <Button
        mode="contained"
        icon="send"
        onPress={onPublish}
        disabled={!readiness.canPublish || busy}
        loading={busy}
        style={{ marginTop: spacing.sm }}
        testID="item-publish"
      >
        {t('business.items.moderation.publish', 'Publish')}
      </Button>
      {!readiness.canPublish ? (
        <Text variant="bodySmall" style={{ color: colors.text.secondary, marginTop: spacing.xs, textAlign: 'center' }}>
          {t('business.itemEdit.readiness.publishHint', 'Add a price and stock to publish.')}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center' },
  bar: { height: 6, borderRadius: 3, overflow: 'hidden' },
  barFill: { height: 6, borderRadius: 3 },
  step: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 40 },
});

import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Button, Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTheme } from '../../../contexts/ThemeContext';
import type { ActionNeededItemProps } from '../../common/ActionNeededItem';
import type { TodoTipCard } from '../../../hooks/business/useBusinessTodoChecklist';
import type { TodoProgress } from '../../../utils/businessTodoChecklist';

type Icon = React.ComponentProps<typeof MaterialCommunityIcons>['name'];

function ProgressBar({ ratio, testID }: { ratio: number; testID?: string }) {
  const { colors } = useTheme();
  const pct = Math.max(0, Math.min(1, ratio)) * 100;
  return (
    <View testID={testID} style={[styles.track, { backgroundColor: colors.divider }]}>
      <View style={[styles.fill, { width: `${pct}%`, backgroundColor: colors.primary.main }]} />
    </View>
  );
}

export function TodoSectionLabel({ label, trailing }: { label: string; trailing?: React.ReactNode }) {
  const { colors, typography } = useTheme();
  return (
    <View style={styles.sectionRow}>
      <Text style={[typography.overline, { color: colors.text.secondary, letterSpacing: 1, flex: 1 }]}>
        {label}
      </Text>
      {trailing}
    </View>
  );
}

/** "2 of 5 done" with what is left, and a thin bar. */
export function TodoProgressHeader({ progress, tipCount }: { progress: TodoProgress; tipCount: number }) {
  const { t } = useTranslation();
  const { colors, borderRadius, spacing, swiftRadius } = useTheme();
  if (progress.total === 0) return null;
  const left = progress.left > 0 ? t('business.todo.progress.left', '{{count}} left', { count: progress.left }) : null;
  const tips =
    tipCount > 0
      ? t('business.todo.progress.tips', 'plus {{count}} tip', { count: tipCount })
      : null;
  const subtitle = left
    ? tips
      ? `${left}, ${tips}`
      : left
    : tipCount > 0
      ? t('business.todo.progress.onlyTips', '{{count}} tip to look at', { count: tipCount })
      : null;
  return (
    <View
      testID="todo-progress"
      style={[
        styles.progressCard,
        {
          backgroundColor: colors.surface,
          borderColor: colors.divider,
          ...swiftRadius.card,
          padding: spacing.md,
          marginBottom: spacing.md,
        },
      ]}
    >
      <View style={styles.progressTop}>
        <Text variant="titleMedium" style={{ color: colors.text.primary, fontWeight: '700', flex: 1 }}>
          {t('business.todo.progress.done', '{{done}} of {{total}} done', {
            done: progress.done,
            total: progress.total,
          })}
        </Text>
        {subtitle ? (
          <Text variant="bodySmall" style={{ color: colors.text.secondary }}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      <ProgressBar ratio={progress.done / progress.total} testID="todo-progress-bar" />
    </View>
  );
}

/** One checklist row: icon tile, title, one line of why, a count if more than one, and a chevron. */
export function TodoRow({ kind, title, subtitle, icon, count, priority, onPress }: ActionNeededItemProps) {
  const { colors, borderRadius, swiftRadius } = useTheme();
  const critical = priority === 'critical';
  const tone =
    priority === 'critical'
      ? { fg: colors.error.main, bg: colors.errorTint }
      : priority === 'high'
        ? { fg: colors.warning.dark, bg: colors.warningTint }
        : { fg: colors.primary.main, bg: colors.primaryTint };
  return (
    <Pressable
      testID={`todo-row-${kind}`}
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: colors.surface,
          borderColor: critical ? colors.error.main : colors.divider,
          ...swiftRadius.card,
          opacity: pressed ? 0.85 : 1,
        },
      ]}
    >
      <View style={[styles.iconTile, { backgroundColor: tone.bg, borderRadius: borderRadius.icon }]}>
        <MaterialCommunityIcons name={icon as Icon} size={22} color={tone.fg} />
      </View>
      <View style={styles.flex}>
        <Text variant="titleSmall" style={{ color: colors.text.primary, fontWeight: '700' }} numberOfLines={2}>
          {title}
        </Text>
        {subtitle ? (
          <Text variant="bodySmall" style={{ color: colors.text.secondary, marginTop: 2 }} numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {(count ?? 0) > 1 ? (
        <View style={[styles.badge, { backgroundColor: tone.fg }]}>
          <Text style={{ color: colors.primary.contrast, fontWeight: '700', fontSize: 12 }}>{count}</Text>
        </View>
      ) : null}
      <MaterialCommunityIcons name="chevron-right" size={22} color={colors.text.secondary} />
    </Pressable>
  );
}

/** A tip: visibly softer than a to-do, with a tag, a close button and one action. */
export function TodoTip({ tip }: { tip: TodoTipCard }) {
  const { t } = useTranslation();
  const { colors, borderRadius, spacing, swiftRadius } = useTheme();
  return (
    <View
      testID={`todo-tip-${tip.id}`}
      style={[
        styles.tip,
        {
          backgroundColor: colors.surfaceInput,
          borderColor: colors.divider,
          ...swiftRadius.card,
          padding: spacing.md,
        },
      ]}
    >
      <View style={styles.tipTop}>
        <View style={[styles.tag, { backgroundColor: colors.primaryTint }]}>
          <MaterialCommunityIcons name={tip.icon as Icon} size={14} color={colors.primary.main} />
          <Text style={{ color: colors.primary.main, fontWeight: '700', fontSize: 11, letterSpacing: 0.6 }}>
            {t('business.todo.tip.tag', 'Tip').toUpperCase()}
          </Text>
        </View>
        <View style={styles.flex} />
        <Pressable
          testID={`todo-tip-dismiss-${tip.id}`}
          accessibilityRole="button"
          accessibilityLabel={t('business.todo.tip.dismiss', 'Dismiss tip')}
          hitSlop={12}
          onPress={tip.onDismiss}
        >
          <MaterialCommunityIcons name="close" size={20} color={colors.text.secondary} />
        </Pressable>
      </View>
      <Text variant="titleSmall" style={{ color: colors.text.primary, fontWeight: '700', marginTop: 8 }}>
        {tip.title}
      </Text>
      <Text variant="bodySmall" style={{ color: colors.text.secondary, marginTop: 2 }}>
        {tip.body}
      </Text>
      {tip.progress ? (
        <View style={{ marginTop: 10 }}>
          <ProgressBar ratio={tip.progress.current / Math.max(1, tip.progress.target)} />
        </View>
      ) : null}
      <Button
        mode="outlined"
        compact
        onPress={tip.onAction}
        style={styles.tipCta}
        textColor={colors.primary.main}
        testID={`todo-tip-cta-${tip.id}`}
      >
        {tip.cta}
      </Button>
    </View>
  );
}

export function TodoEmptyState({ onGoHome }: { onGoHome: () => void }) {
  const { t } = useTranslation();
  const { colors, borderRadius, swiftRadius } = useTheme();
  return (
    <View testID="todo-empty" style={styles.empty}>
      <View style={[styles.emptyIcon, { backgroundColor: colors.successTint, borderRadius: borderRadius.icon }]}>
        <MaterialCommunityIcons name="check-circle-outline" size={40} color={colors.success.main} />
      </View>
      <Text variant="titleLarge" style={{ color: colors.text.primary, fontWeight: '700', marginTop: 16, textAlign: 'center' }}>
        {t('business.todo.empty.title', 'You’re all caught up')}
      </Text>
      <Text variant="bodyMedium" style={{ color: colors.text.secondary, marginTop: 8, textAlign: 'center' }}>
        {t(
          'business.todo.empty.body',
          'New to-dos and tips will show up here. Meanwhile, Home shows what’s happening now.'
        )}
      </Text>
      <Button mode="contained" onPress={onGoHome} style={{ marginTop: 20 }} testID="todo-empty-home">
        {t('business.todo.empty.cta', 'Back to Home')}
      </Button>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  track: { height: 6, borderRadius: 3, overflow: 'hidden', marginTop: 10 },
  fill: { height: 6, borderRadius: 3 },
  sectionRow: { flexDirection: 'row', alignItems: 'center', marginTop: 8, marginBottom: 10 },
  progressCard: { borderWidth: 1 },
  progressTop: { flexDirection: 'row', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, padding: 12, marginBottom: 8 },
  iconTile: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  badge: { minWidth: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  tip: { borderWidth: 1, marginBottom: 8 },
  tipTop: { flexDirection: 'row', alignItems: 'center' },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 },
  tipCta: { alignSelf: 'flex-start', marginTop: 12 },
  empty: { alignItems: 'center', paddingVertical: 48, paddingHorizontal: 24 },
  emptyIcon: { width: 72, height: 72, alignItems: 'center', justifyContent: 'center' },
});

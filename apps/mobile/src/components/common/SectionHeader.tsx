import { Pressable, StyleSheet, View } from 'react-native';
import { useTheme } from '@/contexts/ThemeContext';
import { AppText } from './AppText';
import { Trail } from './Trail';

type Props = {
  title: string;
  actionLabel?: string;
  onAction?: () => void;
};

export function SectionHeader({ title, actionLabel, onAction }: Props) {
  const { spacing, colors } = useTheme();
  return (
    <View style={[styles.row, { paddingHorizontal: spacing.md, marginBottom: spacing.sm }]}>
      <View style={[styles.titleWrap, { marginRight: spacing.sm }]}>
        <AppText role="h3" accessibilityRole="header" style={{ flexShrink: 1 }} numberOfLines={1}>
          {title}
        </AppText>
        <Trail width={18} style={{ marginLeft: spacing.xs, opacity: 0.7 }} />
      </View>
      {actionLabel && onAction ? (
        <Pressable onPress={onAction} accessibilityRole="button" hitSlop={8}>
          <AppText role="label" color={colors.primary.main}>
            {actionLabel}
          </AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  titleWrap: { flex: 1, flexDirection: 'row', alignItems: 'center' },
});

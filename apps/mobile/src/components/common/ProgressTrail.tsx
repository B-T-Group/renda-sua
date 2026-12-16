import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '@/contexts/ThemeContext';
import { progressSegments } from '@/theme/progressTrail';
import { Trail } from './Trail';

type Props = {
  /** Number of steps. */
  steps: number;
  /** Zero-based index of the step the person is on. Steps before it are done. */
  current: number;
  /** Everything is done: all segments blue, no gold. */
  complete?: boolean;
  /** Screen-reader label, e.g. "Step 2 of 3". */
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
};

/**
 * Progress as slanted segments with the speed-line trail behind it.
 * Done is blue, the current step is gold ("now"), the rest is a quiet line.
 */
export function ProgressTrail({ steps, current, complete = false, accessibilityLabel, style }: Props) {
  const { colors, spacing } = useTheme();
  const segments = progressSegments(steps, current, complete);
  const now = Math.min(Math.max(current, 0), Math.max(steps - 1, 0));
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min: 0, max: steps, now: complete ? steps : now + 1 }}
      style={[styles.row, style]}
    >
      <Trail width={14} color={colors.primary.main} style={{ marginRight: spacing.xs }} />
      <View style={[styles.bar, { gap: 4 }]}>
        {segments.map((state, i) => (
          <View
            key={i}
            testID={`progress-trail-${state}`}
            style={[
              styles.segment,
              {
                backgroundColor:
                  state === 'done' ? colors.primary.main : state === 'now' ? colors.accent.main : colors.divider,
              },
            ]}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  bar: { flex: 1, flexDirection: 'row', paddingHorizontal: 2 },
  segment: { flex: 1, height: 6, borderRadius: 1.5, transform: [{ skewX: '-20deg' }] },
});

import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '@/contexts/ThemeContext';
import { trailMetrics } from '@/theme/trail';

type Props = {
  /** Width of the longest line. */
  width?: number;
  color?: string;
  /** Fill the parent's width (lines at 100%, 70%, 45%) instead of a fixed width. */
  stretch?: boolean;
  style?: StyleProp<ViewStyle>;
};

/** The Rendasua speed-line trail. Decorative, so it is hidden from screen readers. */
export function Trail({ width = 22, color, stretch = false, style }: Props) {
  const { colors } = useTheme();
  const tint = color ?? colors.primary.main;
  const m = trailMetrics(width);
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[{ width: stretch ? '100%' : width, height: m.height, gap: m.gap }, styles.wrap, style]}
    >
      {m.lines.map((l, i) => (
        <View
          key={i}
          style={{ width: stretch ? `${Math.round((l.width / width) * 100)}%` : l.width, height: m.thickness, borderRadius: m.thickness, backgroundColor: tint, opacity: l.opacity }}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'flex-end', justifyContent: 'space-between' },
});

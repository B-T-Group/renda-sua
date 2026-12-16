import { View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { useTheme } from '../../contexts/ThemeContext';

/** Empty Reels feed: phone frame with a play glyph. */
export function ReelsEmptyIllustration() {
  const { colors } = useTheme();
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel="No short videos yet"
      style={{ alignItems: 'center' }}
    >
      <Svg width={120} height={120} viewBox="0 0 120 120">
        <Rect
          x="34"
          y="16"
          width="52"
          height="88"
          rx="10"
          fill={colors.primary.light}
          opacity={0.35}
        />
        <Rect
          x="40"
          y="24"
          width="40"
          height="64"
          rx="6"
          fill={colors.primary.main}
          opacity={0.55}
        />
        <Path
          d="M52 44 L72 56 L52 68 Z"
          fill={colors.primary.contrast}
          opacity={0.95}
        />
        <Circle cx="60" cy="96" r="4" fill={colors.text.secondary} opacity={0.45} />
      </Svg>
    </View>
  );
}

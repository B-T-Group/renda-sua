import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/contexts/ThemeContext';
import { useReducedMotion } from '@/theme/motionHooks';
import { trailMetrics } from '@/theme/trail';
import { fontFamily } from '@/theme/fonts';
import type { RoleIntroChip, RoleIntroSlide } from '@/constants/roleIntro';

type IconName = keyof typeof MaterialCommunityIcons.glyphMap;

/** Where chips sit around the hero circle, as offsets from the circle centre. */
const CHIP_SPOTS = [
  { x: -0.98, y: -0.78 },
  { x: 0.62, y: 0.74 },
  { x: 0.7, y: -0.98 },
] as const;

function useFloat(active: boolean, delay: number, distance: number) {
  const reduced = useReducedMotion();
  const y = useSharedValue(0);
  useEffect(() => {
    if (!active || reduced) {
      cancelAnimation(y);
      y.value = 0;
      return;
    }
    const half = { duration: 1600, easing: Easing.inOut(Easing.quad) };
    y.value = withDelay(
      delay,
      withRepeat(withSequence(withTiming(-distance, half), withTiming(0, half)), -1, false)
    );
    return () => cancelAnimation(y);
  }, [active, reduced, delay, distance, y]);
  return useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
}

function Chip({
  chip,
  active,
  index,
  style,
}: {
  chip: RoleIntroChip;
  active: boolean;
  index: number;
  style: object;
}) {
  const { t } = useTranslation();
  const { colors, swiftRadius } = useTheme();
  const float = useFloat(active, 250 * index, 5);
  const bg = chip.accent ? colors.accent.main : '#FFFFFF';
  const fg = chip.accent ? colors.accent.ink : colors.primary.dark;
  return (
    <Animated.View
      style={[
        styles.chip,
        swiftRadius.button,
        { backgroundColor: bg },
        style,
        float,
      ]}
    >
      <MaterialCommunityIcons name={chip.icon as IconName} size={18} color={fg} />
      <Text numberOfLines={1} style={[styles.chipLabel, { color: fg, fontFamily: fontFamily.semibold }]}>
        {t(chip.key, chip.label)}
      </Text>
    </Animated.View>
  );
}

/** Speed lines trailing the hero circle: the Rendasua "on its way" mark. */
function HeroTrail({ color }: { color: string }) {
  const m = trailMetrics(64);
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.heroTrail, { gap: m.gap * 2.4 }]}
    >
      {m.lines.map((l, i) => (
        <View
          key={i}
          style={{
            width: l.width,
            height: 5,
            borderRadius: 5,
            backgroundColor: color,
            opacity: l.opacity,
          }}
        />
      ))}
    </View>
  );
}

type Props = {
  slide: RoleIntroSlide;
  width: number;
  height: number;
  active: boolean;
};

/** Bold, code-built illustration for one role intro slide. Decorative except the chip words. */
export function RoleIntroArt({ slide, width, height, active }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const hero = Math.min(176, Math.round(Math.min(width, height) * 0.46));
  const cx = width / 2;
  const cy = height * 0.52;
  const heroFloat = useFloat(active, 0, 6);
  const route = `M ${width * 0.04} ${height * 0.96} C ${width * 0.2} ${height * 0.62}, ${
    width * 0.32
  } ${height * 0.86}, ${cx - hero * 0.5} ${cy + hero * 0.2}`;

  return (
    <View style={{ width, height }}>
      <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
        <Circle cx={width * 0.9} cy={height * 0.12} r={hero * 0.95} fill="#FFFFFF" opacity={0.07} />
        <Circle cx={width * 0.08} cy={height * 0.3} r={hero * 0.42} fill="#FFFFFF" opacity={0.06} />
        <Circle cx={cx} cy={cy} r={hero * 0.86} fill="#FFFFFF" opacity={0.08} />
        <Path
          d={route}
          stroke={colors.accent.main}
          strokeWidth={3}
          strokeDasharray="2 9"
          strokeLinecap="round"
          fill="none"
          opacity={0.9}
        />
      </Svg>

      <Animated.View
        style={[
          styles.heroWrap,
          { left: cx - hero / 2, top: cy - hero / 2, width: hero, height: hero },
          heroFloat,
        ]}
      >
        <View style={{ position: 'absolute', right: hero + 10, top: hero / 2 - 16 }}>
          <HeroTrail color="#FFFFFF" />
        </View>
        <View
          style={[
            styles.hero,
            { width: hero, height: hero, borderRadius: hero / 2, backgroundColor: '#FFFFFF' },
          ]}
        >
          <MaterialCommunityIcons
            name={slide.icon as IconName}
            size={Math.round(hero * 0.5)}
            color={colors.primary.main}
          />
        </View>
      </Animated.View>

      {slide.chips.map((c, i) => {
        const spot = CHIP_SPOTS[i % CHIP_SPOTS.length];
        const label = t(c.key, c.label);
        // Rough chip width (icon + padding + text) so a chip never runs off the screen edge.
        const chipWidth = 52 + label.length * 7.4;
        const left = Math.max(12, Math.min(width - 12 - chipWidth, cx + spot.x * hero * 0.95 - 50));
        const top = cy + spot.y * hero * 0.72 - 18;
        return (
          <Chip
            key={c.key}
            chip={c}
            index={i}
            active={active}
            style={{ position: 'absolute', left, top }}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  heroWrap: { position: 'absolute' },
  hero: {
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.22,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 },
    elevation: 10,
  },
  heroTrail: { alignItems: 'flex-end' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    shadowColor: '#000',
    shadowOpacity: 0.16,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  chipLabel: { fontSize: 13 },
});

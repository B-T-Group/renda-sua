import React, { useEffect, useRef } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Rect } from 'react-native-svg';
import { useTranslation } from 'react-i18next';
import { brandFaceStyle, fontFamily } from '@/theme/fonts';
import type { RoleIntroChip } from '@/constants/roleIntro';
import { FTUE_EASE } from '../ftueMotion';
import { ParallaxLayer } from '../FtuePager';

/** Fixed Sillage palette for the illustrations on the blue art band (same in light and dark). */
export const P = {
  blue: '#0A4FB5',
  blue2: '#2F6FD6',
  blue3: '#083A86',
  gold: '#F5B91E',
  goldInk: '#3B2900',
  goldText: '#7A5200',
  ink: '#0F1B2D',
  mut: '#52607A',
  tint: '#EAF1FB',
  line: '#DCE5F3',
  ok: '#0F766E',
  white: '#FFFFFF',
} as const;

export type IconName = keyof typeof MaterialCommunityIcons.glyphMap;

export function Icon({ name, size = 18, color = P.blue3 }: { name: string; size?: number; color?: string }) {
  return <MaterialCommunityIcons name={name as IconName} size={size} color={color} />;
}

export type MomentProps = {
  active: boolean;
  reduced: boolean;
  /** Store name or first name from the personalise step (may be empty). */
  name: string;
  /** Shopper city from the personalise step (may be empty). */
  city: string;
  chips: RoleIntroChip[];
};

/** Card on the blue band: white, Sillage asymmetric corners, soft deep shadow. */
export function Card({ style, children }: { style?: StyleProp<ViewStyle>; children: React.ReactNode }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Txt({
  children,
  size = 13,
  weight = 600,
  color = P.ink,
  display,
  style,
  lines,
}: {
  children: React.ReactNode;
  size?: number;
  weight?: 400 | 500 | 600 | 700;
  color?: string;
  display?: boolean;
  style?: StyleProp<import('react-native').TextStyle>;
  lines?: number;
}) {
  return (
    <Text
      numberOfLines={lines}
      style={[
        display ? { fontFamily: weight >= 700 ? fontFamily.displayBold : fontFamily.display } : brandFaceStyle(weight),
        { fontSize: size, lineHeight: Math.round(size * 1.3), color },
        style,
      ]}
    >
      {children}
    </Text>
  );
}

/** Shows once a slide settles: rises in after `delay` ms. Reduced motion: already there. */
export function useSettleIn(active: boolean, reduced: boolean, delay = 0) {
  const v = useSharedValue(reduced ? 1 : 0);
  const done = useRef(false);
  useEffect(() => {
    if (reduced) {
      v.value = 1;
      return;
    }
    if (active && !done.current) {
      done.current = true;
      v.value = withDelay(delay, withTiming(1, { duration: 520, easing: FTUE_EASE }));
    }
  }, [active, reduced, delay, v]);
  return useAnimatedStyle(() => ({
    opacity: v.value,
    transform: [{ translateY: (1 - v.value) * 14 }, { scale: 0.94 + 0.06 * v.value }],
  }));
}

function MomentChip({
  chip,
  on,
  n,
  active,
  reduced,
}: {
  chip: RoleIntroChip;
  on: boolean;
  n: number;
  active: boolean;
  reduced: boolean;
}) {
  const { t } = useTranslation();
  const settle = useSettleIn(active, reduced, n * 120 + 350);
  const lit = useSharedValue(on ? 1 : 0);
  useEffect(() => {
    lit.value = reduced ? (on ? 1 : 0) : withSpring(on ? 1 : 0, { damping: 14, stiffness: 180 });
  }, [on, reduced, lit]);
  const pop = useAnimatedStyle(() => ({ transform: [{ scale: 1 + 0.06 * lit.value }] }));
  return (
    <Animated.View style={settle}>
      <Animated.View style={[styles.chip, { backgroundColor: on ? P.gold : P.white }, pop]}>
        <Icon name={chip.icon} size={16} color={on ? P.goldInk : P.blue3} />
        <Txt size={13} weight={600} color={on ? P.goldInk : P.blue3}>
          {t(chip.key, chip.label)}
        </Txt>
      </Animated.View>
    </Animated.View>
  );
}

/**
 * The slide's approved chips under each moment: they stagger in once the slide settles,
 * the one matching the moment lights up gold, and they drift a little with the swipe.
 */
export function MomentChips({
  chips,
  cur,
  active,
  reduced,
}: {
  chips: RoleIntroChip[];
  cur: number;
  active: boolean;
  reduced: boolean;
}) {
  return (
    <ParallaxLayer depth={0.18} style={styles.chips}>
      {chips.map((c, n) => (
        <MomentChip key={c.key} chip={c} on={cur === n} n={n} active={active} reduced={reduced} />
      ))}
    </ParallaxLayer>
  );
}

/** Cross-fades from `a` to `b` when `on` flips (Pending → Paid, Accept → Accepted…). */
export function Swap({
  on,
  a,
  b,
  reduced,
  style,
}: {
  on: boolean;
  a: React.ReactNode;
  b: React.ReactNode;
  reduced: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const v = useSharedValue(on ? 1 : 0);
  useEffect(() => {
    v.value = reduced ? (on ? 1 : 0) : withTiming(on ? 1 : 0, { duration: 320, easing: FTUE_EASE });
  }, [on, reduced, v]);
  const sa = useAnimatedStyle(() => ({ opacity: 1 - v.value, transform: [{ scale: 1 - 0.12 * v.value }] }));
  const sb = useAnimatedStyle(() => ({ opacity: v.value, transform: [{ scale: 0.88 + 0.12 * v.value }] }));
  return (
    <View style={style}>
      <Animated.View style={sa}>{a}</Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, styles.center, sb]} pointerEvents="none">
        {b}
      </Animated.View>
    </View>
  );
}

export function Pill({
  label,
  bg,
  fg,
  icon,
  dot,
}: {
  label: string;
  bg: string;
  fg: string;
  icon?: string;
  dot?: string;
}) {
  return (
    <View style={[styles.pill, { backgroundColor: bg }]}>
      {icon ? <Icon name={icon} size={14} color={fg} /> : null}
      {dot ? <View style={[styles.dot, { backgroundColor: dot }]} /> : null}
      <Txt size={12.5} weight={700} color={fg}>
        {label}
      </Txt>
    </View>
  );
}

/** Simple speaker illustration used as the sample product. */
export function SpeakerArt({ size = 64 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <Rect x={14} y={6} width={36} height={52} rx={9} fill={P.blue3} />
      <Circle cx={32} cy={21} r={6} fill={P.gold} />
      <Circle cx={32} cy={42} r={10.5} fill={P.blue2} />
      <Circle cx={32} cy={42} r={4} fill={P.tint} />
    </Svg>
  );
}

export function Avatar({ letter, size = 42, bg = P.gold, fg = P.goldInk }: { letter: string; size?: number; bg?: string; fg?: string }) {
  return (
    <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2, backgroundColor: bg }]}>
      <Txt size={Math.round(size * 0.42)} weight={700} display color={fg}>
        {letter}
      </Txt>
    </View>
  );
}

export const styles = StyleSheet.create({
  card: {
    backgroundColor: P.white,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 8,
    borderBottomRightRadius: 22,
    borderBottomLeftRadius: 8,
    shadowColor: '#05143C',
    shadowOpacity: 0.3,
    shadowRadius: 17,
    shadowOffset: { width: 0, height: 12 },
    elevation: 8,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, paddingHorizontal: 14 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderTopLeftRadius: 12,
    borderTopRightRadius: 5,
    borderBottomRightRadius: 12,
    borderBottomLeftRadius: 5,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderTopLeftRadius: 10,
    borderTopRightRadius: 4,
    borderBottomRightRadius: 10,
    borderBottomLeftRadius: 4,
  },
  dot: { width: 7, height: 7, borderRadius: 4 },
  center: { alignItems: 'center', justifyContent: 'center' },
  avatar: { alignItems: 'center', justifyContent: 'center' },
  stack: { width: '100%', alignItems: 'center', gap: 14 },
  row: { flexDirection: 'row', alignItems: 'center' },
});

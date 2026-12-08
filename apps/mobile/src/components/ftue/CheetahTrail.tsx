import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import Svg, { Line } from 'react-native-svg';
import { useTheme } from '@/contexts/ThemeContext';
import { FTUE_EASE } from './ftueMotion';

/** White cheetah cut from the official app icon (assets/rendasua.png), tinted at use. */
export const brandCheetah = require('../../../assets/brand/rendasua-cheetah.png');
/** 480 × 173 */
export const BRAND_CHEETAH_RATIO = 173 / 480;

export function BrandCheetah({ width, color }: { width: number; color: string }) {
  return (
    <Image
      source={brandCheetah}
      style={{ width, height: Math.round(width * BRAND_CHEETAH_RATIO), tintColor: color }}
      resizeMode="contain"
      accessibilityIgnoresInvertColors
    />
  );
}

const CHEETAH_W = 42;

/**
 * Page indicator: the Rendasua cheetah runs along a dashed gold trail to the current step,
 * with a short burst of speed lines each time it moves. Decorative; the pager carries the
 * accessible position.
 */
export function CheetahTrail({ count, index, reduced }: { count: number; index: number; reduced: boolean }) {
  const { colors } = useTheme();
  const [w, setW] = useState(0);
  const pct = count > 1 ? index / (count - 1) : 0;
  const x = useSharedValue(pct);
  const burst = useSharedValue(0);

  useEffect(() => {
    x.value = withTiming(pct, { duration: reduced ? 0 : 650, easing: FTUE_EASE });
    if (!reduced) {
      burst.value = withSequence(withTiming(1, { duration: 80 }), withTiming(0, { duration: 700 }));
    }
  }, [pct, reduced, x, burst]);

  const runner = useAnimatedStyle(() => ({ transform: [{ translateX: x.value * w - CHEETAH_W / 2 }] }), [w]);
  const done = useAnimatedStyle(() => ({ width: x.value * w }), [w]);
  const lines = useAnimatedStyle(() => ({
    opacity: burst.value,
    transform: [{ translateX: -6 * (1 - burst.value) }, { scaleX: 0.4 + 0.6 * burst.value }],
  }));

  const onLayout = (e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width);

  return (
    <View
      style={styles.wrap}
      onLayout={onLayout}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID="ftue-cheetah-trail"
    >
      {w > 0 ? (
        <>
          <Svg width={w} height={30} style={StyleSheet.absoluteFill}>
            <Line x1={0} y1={15} x2={w} y2={15} stroke={colors.accent.main} strokeWidth={3} strokeDasharray="7 6" strokeLinecap="round" />
          </Svg>
          <Animated.View style={[styles.done, { backgroundColor: colors.primary.main }, done]} />
          {Array.from({ length: count }).map((_, k) => {
            const left = (count > 1 ? k / (count - 1) : 0) * w - 6;
            const on = k <= index;
            return (
              <View
                key={k}
                style={[
                  styles.node,
                  {
                    left,
                    borderColor: on ? colors.primary.main : colors.accent.main,
                    backgroundColor: on ? colors.primary.main : '#FFFFFF',
                  },
                ]}
              />
            );
          })}
          <Animated.View style={[styles.runner, runner]}>
            <Animated.View style={[styles.lines, lines]}>
              <View style={[styles.line, { width: 14, backgroundColor: colors.accent.main }]} />
              <View style={[styles.line, { width: 9, backgroundColor: colors.accent.main }]} />
              <View style={[styles.line, { width: 12, backgroundColor: colors.accent.main }]} />
            </Animated.View>
            <BrandCheetah width={CHEETAH_W} color={colors.primary.main} />
          </Animated.View>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { height: 30, marginHorizontal: 30, justifyContent: 'center' },
  done: { position: 'absolute', left: 0, top: 13.5, height: 3, borderRadius: 2 },
  node: { position: 'absolute', top: 9, width: 12, height: 12, borderRadius: 6, borderWidth: 2.5 },
  runner: { position: 'absolute', left: 0, top: 15 - Math.round((CHEETAH_W * BRAND_CHEETAH_RATIO) / 2) - 3, flexDirection: 'row', alignItems: 'center' },
  lines: { position: 'absolute', right: CHEETAH_W - 4, gap: 3, alignItems: 'flex-end' },
  line: { height: 2, borderRadius: 1 },
});

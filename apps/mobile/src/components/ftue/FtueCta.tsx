import React, { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withTiming, Easing } from 'react-native-reanimated';
import { useTheme } from '@/contexts/ThemeContext';
import { brandFaceStyle } from '@/theme/fonts';
import { usePressScale } from '@/theme/motionHooks';
import { BrandCheetah } from './CheetahTrail';

type Props = {
  label: string;
  onPress: () => void;
  /** Final step: a gold cheetah dashes across the button before `onPress` runs. */
  run?: boolean;
  arrow?: boolean;
  disabled?: boolean;
  reduced: boolean;
  compact?: boolean;
  testID?: string;
};

const RUN_MS = 900;

export function FtueCta({ label, onPress, run, arrow, disabled, reduced, compact, testID }: Props) {
  const { colors, swiftRadius } = useTheme();
  const { animatedStyle, onPressIn, onPressOut } = usePressScale();
  const [w, setW] = useState(0);
  const [running, setRunning] = useState(false);
  const fly = useSharedValue(0);

  const finish = useCallback(() => {
    setRunning(false);
    fly.value = 0;
    onPress();
  }, [onPress, fly]);

  const handlePress = useCallback(() => {
    if (disabled || running) return;
    if (!run || reduced || w === 0) {
      onPress();
      return;
    }
    setRunning(true);
    fly.value = withTiming(1, { duration: RUN_MS, easing: Easing.bezier(0.55, 0, 0.25, 1) }, (ok) => {
      if (ok) runOnJS(finish)();
    });
  }, [disabled, running, run, reduced, w, onPress, fly, finish]);

  const flyStyle = useAnimatedStyle(() => ({
    opacity: fly.value > 0 && fly.value < 0.98 ? 1 : 0,
    transform: [{ translateX: -120 + fly.value * (w + 160) }],
  }), [w]);
  const labelStyle = useAnimatedStyle(() => ({ opacity: 1 - Math.min(1, fly.value * 3) }));

  const height = compact ? 50 : 56;
  return (
    <Animated.View style={animatedStyle}>
      <Pressable
        onPress={handlePress}
        onPressIn={onPressIn}
        onPressOut={onPressOut}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityState={{ disabled: !!disabled, busy: running }}
        accessibilityLabel={label}
        onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)}
        style={[
          styles.btn,
          swiftRadius.button,
          { height, backgroundColor: disabled ? colors.border : colors.primary.main },
        ]}
        testID={testID}
      >
        <Animated.View style={[styles.labelRow, labelStyle]}>
          <Text style={[styles.label, { color: disabled ? colors.text.secondary : colors.primary.contrast }]}>{label}</Text>
          {arrow ? (
            <MaterialCommunityIcons name="arrow-right" size={20} color={disabled ? colors.text.secondary : colors.primary.contrast} />
          ) : null}
        </Animated.View>
        <Animated.View pointerEvents="none" style={[styles.fly, flyStyle]}>
          <View style={styles.flyLines}>
            <View style={[styles.flyLine, { width: 26, backgroundColor: colors.accent.main }]} />
            <View style={[styles.flyLine, { width: 18, backgroundColor: colors.accent.main }]} />
            <View style={[styles.flyLine, { width: 22, backgroundColor: colors.accent.main }]} />
          </View>
          <BrandCheetah width={64} color={colors.accent.main} />
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  btn: { overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  label: { fontSize: 17, ...brandFaceStyle(700) },
  fly: { position: 'absolute', left: 0, top: 0, bottom: 0, flexDirection: 'row', alignItems: 'center' },
  flyLines: { gap: 4, alignItems: 'flex-end', marginRight: 4 },
  flyLine: { height: 3, borderRadius: 2 },
});

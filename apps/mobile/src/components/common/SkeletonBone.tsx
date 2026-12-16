import { useEffect, useRef } from 'react';
import { Animated, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';
import { useReducedMotion } from '../../hooks/useReducedMotion';

type Props = {
  height: number;
  width?: number | `${number}%`;
  borderRadius?: number;
  /** Override the neutral grey, e.g. a translucent white on the blue hero. */
  color?: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
};

/** Opacity of a still bone (reduced motion): between the two pulse ends. */
const STILL_OPACITY = 0.7;

/**
 * Placeholder bone used by dashboard / list skeletons. Pulses softly, and stays
 * still when the system "Reduce Motion" setting is on.
 */
export function SkeletonBone({ height, width = '100%', borderRadius = 4, color, testID, style }: Props) {
  const { colors } = useTheme();
  const reduceMotion = useReducedMotion();
  const pulse = useRef(new Animated.Value(0.45)).current;

  useEffect(() => {
    if (reduceMotion) {
      pulse.setValue(STILL_OPACITY);
      return undefined;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 700,
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0.45,
          duration: 700,
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulse, reduceMotion]);

  return (
    <Animated.View
      testID={testID}
      style={[
        {
          height,
          width,
          borderRadius,
          backgroundColor: color ?? colors.divider,
          opacity: pulse,
        },
        style,
      ]}
    />
  );
}

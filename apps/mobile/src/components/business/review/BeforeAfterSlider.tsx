import React, { useCallback, useMemo, useRef } from 'react';
import { Image, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../../contexts/ThemeContext';
import {
  COMPARE_A11Y_STEP,
  clampFraction,
  fractionAtX,
} from '../../../utils/aiReady/beforeAfterSliderMath';

export interface BeforeAfterSliderProps {
  beforeUri: string;
  afterUri: string;
  height?: number;
  /** Start position of the divider, 0..1 (captures only). */
  initialPosition?: number;
  /**
   * True from the moment a finger touches the photo until it lifts. A parent
   * carousel turns its own swipe off meanwhile, so dragging the line never
   * flips the page.
   */
  onInteractionChange?: (active: boolean) => void;
}

const DIVIDER_WIDTH = 3;

/**
 * Drag the divider to compare the original and the cleaned photo in place.
 * The divider follows the finger under it (touch or drag anywhere on the image),
 * and tapping anywhere moves it there. Position, clip width and divider offset
 * are driven by shared values on the UI thread, so nothing re-renders or
 * re-lays out through JS while dragging.
 */
export function BeforeAfterSlider({
  beforeUri,
  afterUri,
  height = 320,
  initialPosition = 0.5,
  onInteractionChange,
}: BeforeAfterSliderProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const pos = useSharedValue(clampFraction(initialPosition));
  const width = useSharedValue(0);

  const interactionRef = useRef(onInteractionChange);
  interactionRef.current = onInteractionChange;
  const notify = useCallback((active: boolean) => {
    interactionRef.current?.(active);
  }, []);

  const gesture = useMemo(() => {
    // Horizontal drags own the gesture; a mostly vertical drag fails so the
    // parent ScrollView keeps scrolling.
    const pan = Gesture.Pan()
      .activeOffsetX([-4, 4])
      .failOffsetY([-12, 12])
      .onBegin(() => {
        runOnJS(notify)(true);
      })
      .onFinalize(() => {
        runOnJS(notify)(false);
      })
      .onStart((e) => {
        pos.value = fractionAtX(e.x, width.value);
      })
      .onUpdate((e) => {
        pos.value = fractionAtX(e.x, width.value);
      });
    const tap = Gesture.Tap().onEnd((e, success) => {
      if (success) pos.value = fractionAtX(e.x, width.value);
    });
    return Gesture.Exclusive(pan, tap);
  }, [notify, pos, width]);

  const clipStyle = useAnimatedStyle(() => ({
    width: width.value * pos.value,
  }));
  const dividerStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: width.value * pos.value - DIVIDER_WIDTH / 2 },
    ],
  }));
  // The before image keeps the full image width so it never squashes as the clip moves.
  const beforeImageStyle = useAnimatedStyle(() => ({ width: width.value }));

  const onLayout = (e: LayoutChangeEvent) => {
    width.value = e.nativeEvent.layout.width;
  };

  return (
    <GestureDetector gesture={gesture}>
      <View
        style={[styles.root, { height, borderColor: colors.divider }]}
        onLayout={onLayout}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={t(
          'business.reviewQueue.photo.compareA11y',
          'Compare before and after'
        )}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => {
          const delta =
            e.nativeEvent.actionName === 'increment'
              ? COMPARE_A11Y_STEP
              : -COMPARE_A11Y_STEP;
          pos.value = clampFraction(pos.value + delta);
        }}
      >
        <Image
          source={{ uri: afterUri }}
          style={[StyleSheet.absoluteFill, styles.img]}
          resizeMode="cover"
        />
        <Animated.View style={[styles.beforeClip, clipStyle]}>
          <Animated.Image
            source={{ uri: beforeUri }}
            style={[styles.img, { height }, beforeImageStyle]}
            resizeMode="cover"
          />
        </Animated.View>
        <Animated.View style={[styles.divider, dividerStyle]}>
          <View style={styles.handle}>
            <MaterialCommunityIcons
              name="arrow-left-right"
              size={18}
              color={colors.primary.main}
            />
          </View>
        </Animated.View>
        <Text style={[styles.label, styles.labelLeft]}>
          {t('business.reviewQueue.photo.before', 'Before')}
        </Text>
        <Text
          style={[
            styles.label,
            styles.labelRight,
            { backgroundColor: colors.primary.main },
          ]}
        >
          {t('business.reviewQueue.photo.after', 'After')}
        </Text>
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  root: {
    width: '100%',
    overflow: 'hidden',
    borderRadius: 22,
    borderTopRightRadius: 8,
    borderBottomLeftRadius: 8,
    borderWidth: 1,
    backgroundColor: '#EEEAE3',
  },
  img: { backgroundColor: '#EEEAE3' },
  beforeClip: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    overflow: 'hidden',
  },
  divider: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: DIVIDER_WIDTH,
    backgroundColor: '#fff',
  },
  handle: {
    position: 'absolute',
    top: '50%',
    left: -(34 - DIVIDER_WIDTH) / 2,
    marginTop: -17,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 3,
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
  },
  label: {
    position: 'absolute',
    bottom: 10,
    color: '#fff',
    fontSize: 12,
    fontWeight: '600',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    overflow: 'hidden',
  },
  labelLeft: { left: 10, backgroundColor: 'rgba(15,23,42,0.72)' },
  labelRight: { right: 10 },
});

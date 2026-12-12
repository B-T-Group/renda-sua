import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTranslation } from 'react-i18next';
import { Text } from 'react-native-paper';
import { useTheme } from '../../contexts/ThemeContext';
import { useScreenReaderEnabled } from '../../hooks/useScreenReaderEnabled';
import { haptics } from '../../services/haptics';
import { fontFamily } from '../../theme/fonts';
import { useReducedMotion } from '../../theme/motionHooks';
import { clampSlide, shouldCompleteSlide } from '../../utils/slideToCompleteMath';
import { CompleteOrderConfirmSheet } from './CompleteOrderConfirmSheet';

/**
 * locked: the order is not ready yet (greyed, not interactive)
 * ready: slide (or, with a screen reader, tap and confirm) to complete
 * completing: the request is running
 * done: the order is complete
 */
export type SlideToCompleteState = 'locked' | 'ready' | 'completing' | 'done';

export interface SlideToCompleteProps {
  state: SlideToCompleteState;
  /** Called once when the client finishes the slide, or confirms in the screen-reader sheet. */
  onComplete: () => void;
  testID?: string;
}

const TRACK_HEIGHT = 56;
const THUMB = 48;
const INSET = 4;
const PULSE_MS = 1200;

export function SlideToComplete({ state, onComplete, testID }: SlideToCompleteProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const screenReader = useScreenReaderEnabled();
  const reduceMotion = useReducedMotion();
  const [width, setWidth] = useState(0);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const maxX = Math.max(width - THUMB - INSET * 2, 0);
  const x = useSharedValue(0);
  const max = useSharedValue(0);
  const ring1 = useSharedValue(0);
  const ring2 = useSharedValue(0);

  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const fire = useCallback(() => {
    void haptics.success();
    onCompleteRef.current();
  }, []);
  const tick = useCallback(() => {
    void haptics.impactLight();
  }, []);

  useEffect(() => {
    max.value = maxX;
  }, [max, maxX]);

  // Park the thumb at the end while the request runs; bring it home if the request fails.
  useEffect(() => {
    if (state === 'completing' || state === 'done') x.value = withTiming(maxX, { duration: 120 });
    else x.value = withSpring(0, { damping: 18, stiffness: 220 });
  }, [state, maxX, x]);

  // One soft gold pulse when the bar switches on while the client is looking at it.
  const previous = useRef<SlideToCompleteState>(state);
  useEffect(() => {
    const switchedOn = previous.current === 'locked' && state === 'ready';
    previous.current = state;
    if (!switchedOn || reduceMotion) return;
    void haptics.impactLight();
    ring1.value = 0;
    ring2.value = 0;
    ring1.value = withTiming(1, { duration: PULSE_MS, easing: Easing.out(Easing.quad) });
    ring2.value = withDelay(260, withTiming(1, { duration: PULSE_MS, easing: Easing.out(Easing.quad) }));
  }, [state, reduceMotion, ring1, ring2]);

  const pan = useMemo(
    () =>
      Gesture.Pan()
        .enabled(state === 'ready')
        .activeOffsetX([-6, 6])
        .failOffsetY([-24, 24])
        .onBegin(() => {
          runOnJS(tick)();
        })
        .onUpdate((event) => {
          x.value = clampSlide(event.translationX, max.value);
        })
        .onEnd(() => {
          if (shouldCompleteSlide(x.value, max.value)) {
            x.value = withTiming(max.value, { duration: 100 });
            runOnJS(fire)();
          } else {
            x.value = withSpring(0, { damping: 18, stiffness: 220 });
          }
        }),
    [state, x, max, fire, tick]
  );

  const thumbStyle = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  const fillStyle = useAnimatedStyle(() => ({
    width: x.value + THUMB + INSET * 2,
    // No darker ring around the thumb while it rests at the start.
    opacity: interpolate(x.value, [0, 8], [0, 1], Extrapolation.CLAMP),
  }));
  const labelStyle = useAnimatedStyle(
    () => ({
      opacity: interpolate(x.value, [0, Math.max(max.value * 0.3, 1)], [1, 0], Extrapolation.CLAMP),
    })
  );
  const ring1Style = useAnimatedStyle(
    () => ({ opacity: (1 - ring1.value) * 0.7, transform: [{ scale: 1 + ring1.value * 0.09 }] })
  );
  const ring2Style = useAnimatedStyle(
    () => ({ opacity: (1 - ring2.value) * 0.5, transform: [{ scale: 1 + ring2.value * 0.09 }] })
  );

  const completeLabel = t('orders.actions.complete', 'Complete order');
  const slideLabel = t('orders.completeOrder.slide', 'Slide to complete order');
  const completingLabel = t('orders.completeOrder.completing', 'Completing…');
  const doneLabel = t('orders.completeOrder.done', 'Order completed');
  const lockedHint = t('orders.completeOrder.lockedHint', 'Available when your order is ready');
  const readyHint = t('orders.completeOrder.readyHint', 'Only once you have your order in hand');

  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);

  if (state === 'done') {
    return (
      <View
        testID={testID}
        accessible
        accessibilityRole="text"
        accessibilityLiveRegion="polite"
        style={[styles.track, styles.centered, { backgroundColor: colors.cta.main }]}
      >
        <View style={styles.row}>
          <MaterialCommunityIcons name="check" size={20} color={colors.cta.contrast} />
          <Text style={[styles.label, { color: colors.cta.contrast, fontFamily: fontFamily.displayBold }]}>
            {doneLabel}
          </Text>
        </View>
      </View>
    );
  }

  if (state === 'locked') {
    return (
      <View testID={testID}>
        <View
          accessible
          accessibilityRole="button"
          accessibilityState={{ disabled: true }}
          accessibilityLabel={completeLabel}
          accessibilityHint={lockedHint}
          style={[styles.track, { backgroundColor: colors.disabled }]}
        >
          <View style={[styles.thumb, { left: INSET, backgroundColor: colors.disabledText }]}>
            <MaterialCommunityIcons name="lock" size={20} color="#FFFFFF" />
          </View>
          {/* The label is a View so it is centred in the track (a Text ignores align/justify). */}
          <View pointerEvents="none" style={[styles.absoluteLabel, styles.centered]}>
            <Text style={[styles.label, { color: colors.disabledText, fontFamily: fontFamily.displayBold }]}>
              {completeLabel}
            </Text>
          </View>
        </View>
        <Text style={[styles.hint, { color: colors.text.secondary }]}>{lockedHint}</Text>
      </View>
    );
  }

  if (screenReader) {
    const busy = state === 'completing';
    return (
      <View testID={testID}>
        <Pressable
          onPress={() => setConfirmOpen(true)}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel={completeLabel}
          accessibilityState={{ disabled: busy, busy }}
          style={[styles.track, styles.centered, { backgroundColor: colors.accent.main }]}
        >
          {busy ? (
            <View style={styles.row}>
              <ActivityIndicator size="small" color={colors.accent.ink} />
              <Text style={[styles.label, { color: colors.accent.ink, fontFamily: fontFamily.displayBold }]}>
                {completingLabel}
              </Text>
            </View>
          ) : (
            <Text style={[styles.label, { color: colors.accent.ink, fontFamily: fontFamily.displayBold }]}>
              {completeLabel}
            </Text>
          )}
        </Pressable>
        <CompleteOrderConfirmSheet
          visible={confirmOpen}
          onDismiss={() => setConfirmOpen(false)}
          onConfirm={() => {
            setConfirmOpen(false);
            fire();
          }}
        />
      </View>
    );
  }

  return (
    <View testID={testID}>
      <Animated.View pointerEvents="none" style={[styles.ring, { borderColor: colors.accent.main }, ring1Style]} />
      <Animated.View pointerEvents="none" style={[styles.ring, { borderColor: colors.accent.main }, ring2Style]} />
      <View
        onLayout={onLayout}
        style={[styles.track, { backgroundColor: colors.accent.main }]}
      >
        <Animated.View style={[styles.fill, fillStyle]} />
        <Animated.View
          pointerEvents="none"
          style={[
            styles.absoluteLabel,
            styles.centered,
            state === 'completing' ? styles.completingLabel : labelStyle,
          ]}
        >
          <Text style={[styles.label, { color: colors.accent.ink, fontFamily: fontFamily.displayBold }]}>
            {state === 'completing' ? completingLabel : slideLabel}
          </Text>
        </Animated.View>
        <GestureDetector gesture={pan}>
          <Animated.View
            testID={testID ? `${testID}-thumb` : undefined}
            style={[styles.thumb, { left: INSET, backgroundColor: colors.primary.main }, thumbStyle]}
          >
            {state === 'completing' ? (
              <ActivityIndicator size="small" color={colors.primary.contrast} />
            ) : (
              <MaterialCommunityIcons name="chevron-double-right" size={26} color={colors.primary.contrast} />
            )}
          </Animated.View>
        </GestureDetector>
      </View>
      <Text style={[styles.hint, { color: colors.text.secondary }]}>{readyHint}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    height: TRACK_HEIGHT,
    borderRadius: TRACK_HEIGHT / 2,
    overflow: 'hidden',
    justifyContent: 'center',
  },
  centered: { alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  fill: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    backgroundColor: 'rgba(27, 19, 0, 0.14)',
    borderRadius: TRACK_HEIGHT / 2,
  },
  thumb: {
    position: 'absolute',
    top: INSET,
    width: THUMB,
    height: THUMB,
    borderRadius: THUMB / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  absoluteLabel: { position: 'absolute', left: THUMB + INSET, right: INSET, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', textAlign: 'center' },
  completingLabel: { left: INSET * 3, right: THUMB + INSET * 3 },
  label: { fontSize: 16, lineHeight: 22 },
  hint: { textAlign: 'center', fontSize: 12, lineHeight: 16, marginTop: 6 },
  ring: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    height: TRACK_HEIGHT,
    borderRadius: TRACK_HEIGHT / 2,
    borderWidth: 2,
  },
});

import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, StyleSheet, View, type PanResponderGestureState, type ViewStyle, type StyleProp } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { FTUE_EASE } from './ftueMotion';

type ParallaxCtx = { pos: SharedValue<number>; k: number; width: number };

const ParallaxContext = createContext<ParallaxCtx | null>(null);

/**
 * Moves its children against the swipe by `depth` × the drag, so art and chips lag a little
 * behind the slide (light parallax). Static when there is no pager around it.
 */
export function ParallaxLayer({
  depth,
  style,
  children,
}: {
  depth: number;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  const ctx = useContext(ParallaxContext);
  const fallback = useSharedValue(0);
  const pos = ctx?.pos ?? fallback;
  const k = ctx?.k ?? 0;
  const width = ctx?.width ?? 0;
  const animated = useAnimatedStyle(() => {
    const rel = Math.max(-1.6, Math.min(1.6, k - pos.value));
    return { transform: [{ translateX: -rel * width * depth }] };
  }, [k, width, depth]);
  return <Animated.View style={[style, animated]}>{children}</Animated.View>;
}

function Slide({
  pos,
  k,
  width,
  children,
}: {
  pos: SharedValue<number>;
  k: number;
  width: number;
  children: React.ReactNode;
}) {
  const animated = useAnimatedStyle(() => ({ transform: [{ translateX: (k - pos.value) * width }] }), [k, width]);
  const ctx = useMemo(() => ({ pos, k, width }), [pos, k, width]);
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { width }, animated]}>
      <ParallaxContext.Provider value={ctx}>{children}</ParallaxContext.Provider>
    </Animated.View>
  );
}

type Props = {
  count: number;
  index: number;
  width: number;
  reduced: boolean;
  onIndexChange: (next: number) => void;
  /** Swiping forward is blocked (with a little rubber band) when this returns false. */
  canGoForward?: (index: number) => boolean;
  renderSlide: (k: number, active: boolean) => React.ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

/**
 * Index-driven swipe pager. `index` stays the single source of truth (the CTA and the visible
 * slide can never disagree); the drag only moves a shared position, and only the current slide
 * and its neighbours are mounted.
 */
function isSwipe(g: PanResponderGestureState): boolean {
  return Math.abs(g.dx) > 10 && Math.abs(g.dx) > Math.abs(g.dy) * 1.2;
}

export function FtuePager({
  count,
  index,
  width,
  reduced,
  onIndexChange,
  canGoForward,
  renderSlide,
  style,
  testID,
}: Props) {
  const pos = useSharedValue(index);
  const [dragging, setDragging] = useState(false);
  const live = useRef({ index, width, count, canGoForward, onIndexChange, reduced });
  live.current = { index, width, count, canGoForward, onIndexChange, reduced };

  useEffect(() => {
    pos.value = withTiming(index, { duration: reduced ? 0 : 550, easing: FTUE_EASE });
  }, [index, reduced, pos]);

  const responder = useMemo(
    () =>
      PanResponder.create({
        // Capture as well, so a horizontal drag that starts on art or a chip still pages.
        onMoveShouldSetPanResponder: (_e, g) => isSwipe(g),
        onMoveShouldSetPanResponderCapture: (_e, g) => isSwipe(g),
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => setDragging(true),
        onPanResponderMove: (_e, g) => {
          const { index: i, width: w, count: n, canGoForward: can } = live.current;
          const forwardOk = i < n - 1 && (can ? can(i) : true);
          let d = g.dx;
          if ((d < 0 && !forwardOk) || (d > 0 && i === 0)) d *= 0.25;
          pos.value = i - d / Math.max(1, w);
        },
        onPanResponderRelease: (_e, g) => {
          const { index: i, width: w, count: n, canGoForward: can, onIndexChange: go, reduced: r } = live.current;
          setDragging(false);
          const forwardOk = i < n - 1 && (can ? can(i) : true);
          const far = Math.abs(g.dx) > w * 0.2 || (Math.abs(g.dx) > 36 && Math.abs(g.vx) > 0.45);
          if (far && g.dx < 0 && forwardOk) {
            go(i + 1);
            return;
          }
          if (far && g.dx > 0 && i > 0) {
            go(i - 1);
            return;
          }
          pos.value = withTiming(i, { duration: r ? 0 : 400, easing: FTUE_EASE });
        },
        onPanResponderTerminate: () => {
          const { index: i, reduced: r } = live.current;
          setDragging(false);
          pos.value = withTiming(i, { duration: r ? 0 : 400, easing: FTUE_EASE });
        },
      }),
    [pos]
  );

  const mounted: number[] = [];
  for (let k = Math.max(0, index - 1); k <= Math.min(count - 1, index + 1); k++) mounted.push(k);

  return (
    <View style={[styles.root, style]} {...responder.panHandlers} testID={testID}>
      {mounted.map((k) => (
        <Slide key={k} pos={pos} k={k} width={width}>
          {renderSlide(k, k === index && !dragging)}
        </Slide>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, overflow: 'hidden' },
});

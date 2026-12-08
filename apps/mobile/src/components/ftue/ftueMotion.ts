import { useEffect, useRef, useState } from 'react';
import {
  Easing,
  cancelAnimation,
  interpolate,
  Extrapolation,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

/** The intro's one easing curve (fast out, soft landing). */
export const FTUE_EASE = Easing.bezier(0.22, 0.8, 0.2, 1);

/**
 * Steps 0..n-1 every `ms` while the slide is on screen. Reduced motion (or an inactive slide)
 * holds the step at `still`, so each moment shows one calm, readable state.
 */
export function useCycle(active: boolean, n: number, ms: number, reduced: boolean, still = 0): number {
  const [k, setK] = useState(still);
  useEffect(() => {
    if (!active || reduced || n < 2) {
      setK(still);
      return;
    }
    setK(0);
    const id = setInterval(() => setK((x) => (x + 1) % n), ms);
    return () => clearInterval(id);
  }, [active, n, ms, reduced, still]);
  return k;
}

/**
 * A 0→1 clock that loops every `ms` while active, for keyframe-style moments.
 * Reduced motion or an inactive slide parks it at `still` (the "done" frame by default).
 */
export function useLoopClock(active: boolean, ms: number, reduced: boolean, still = 1): SharedValue<number> {
  const p = useSharedValue(still);
  useEffect(() => {
    cancelAnimation(p);
    if (!active || reduced) {
      p.value = still;
      return;
    }
    p.value = 0;
    p.value = withRepeat(withTiming(1, { duration: ms, easing: Easing.linear }), -1, false);
    return () => cancelAnimation(p);
  }, [active, ms, reduced, still, p]);
  return p;
}

/** Counts towards `target` with an ease-out; jumps straight there when reduced or inactive. */
export function useCountUp(target: number, active: boolean, reduced: boolean, ms = 700): number {
  const [v, setV] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    if (!active || reduced) {
      from.current = target;
      setV(target);
      return;
    }
    const start = from.current;
    const t0 = Date.now();
    let raf = 0;
    const step = () => {
      const p = Math.min(1, (Date.now() - t0) / ms);
      const e = 1 - Math.pow(1 - p, 3);
      const val = Math.round(start + (target - start) * e);
      from.current = val;
      setV(val);
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, active, reduced, ms]);
  return v;
}

/** Clamped keyframe lookup for worklets: kf(p, [0, .2, 1], [0, 1, 1]). */
export function kf(p: number, input: number[], output: number[]): number {
  'worklet';
  return interpolate(p, input, output, Extrapolation.CLAMP);
}

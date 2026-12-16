import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';
import { useTranslation } from 'react-i18next';
import { useCycle, useLoopClock } from '../ftueMotion';
import { Icon, MomentChips, P, Txt, styles as s, type MomentProps } from './primitives';

export type MapMode = 'delivery' | 'pickup' | 'eatIn';

type Pt = [number, number];
type Seg = [Pt, Pt, Pt, Pt];

/** "M48 112 C 92 112 100 78 140 78 S 204 40 248 40" as two cubic segments. */
const ROUTE: Seg[] = [
  [[48, 112], [92, 112], [100, 78], [140, 78]],
  [[140, 78], [180, 78], [204, 40], [248, 40]],
];
const ROUTE_D = 'M48 112 C 92 112 100 78 140 78 S 204 40 248 40';
const WALK: Seg[] = [[[230, 136], [180, 136], [130, 120], [84, 116]]];

function onPath(segs: Seg[], t: number): Pt {
  'worklet';
  const n = segs.length;
  const x = Math.min(0.9999, Math.max(0, t)) * n;
  const i = Math.floor(x);
  const u = x - i;
  const [a, b, c, d] = segs[i];
  const m = 1 - u;
  const px = m * m * m * a[0] + 3 * m * m * u * b[0] + 3 * m * u * u * c[0] + u * u * u * d[0];
  const py = m * m * m * a[1] + 3 * m * m * u * b[1] + 3 * m * u * u * c[1] + u * u * u * d[1];
  return [px, py];
}

const MAP_W = 300;
const MAP_H = 150;

function Mover({
  clock,
  segs,
  scale,
  size,
  children,
}: {
  clock: ReturnType<typeof useLoopClock>;
  segs: Seg[];
  scale: number;
  size: number;
  children: React.ReactNode;
}) {
  const st = useAnimatedStyle(() => {
    const [x, y] = onPath(segs, clock.value);
    return { transform: [{ translateX: x * scale - size / 2 }, { translateY: y * scale - size / 2 }] };
  }, [scale, size]);
  return <Animated.View style={[styles.mover, { width: size, height: size }, st]}>{children}</Animated.View>;
}

function Ring({ delay, active, reduced, scale }: { delay: number; active: boolean; reduced: boolean; scale: number }) {
  const v = useSharedValue(0);
  useEffect(() => {
    cancelAnimation(v);
    if (!active || reduced) {
      v.value = 0;
      return;
    }
    v.value = withDelay(delay, withRepeat(withTiming(1, { duration: 1800, easing: Easing.out(Easing.quad) }), -1, false));
  }, [active, reduced, delay, v]);
  const st = useAnimatedStyle(() => ({ opacity: 0.8 * (1 - v.value), transform: [{ scale: 0.6 + v.value * 1.2 }] }));
  const d = 36 * scale;
  return (
    <Animated.View
      style={[
        styles.ring,
        { width: d, height: d, borderRadius: d / 2, left: 60 * scale - d / 2, top: 112 * scale - d / 2 },
        st,
      ]}
    />
  );
}

function Seat({ x, y, n, active, reduced, scale }: { x: number; y: number; n: number; active: boolean; reduced: boolean; scale: number }) {
  const v = useSharedValue(reduced ? 1 : 0);
  useEffect(() => {
    if (reduced) {
      v.value = 1;
      return;
    }
    v.value = 0;
    if (active) v.value = withDelay(100 + n * 150, withSpring(1, { damping: 9, stiffness: 160 }));
  }, [active, reduced, n, v]);
  const st = useAnimatedStyle(() => ({ transform: [{ scale: v.value }] }));
  const d = 12 * scale;
  return (
    <Animated.View
      style={[styles.seat, { width: d, height: d, borderRadius: d / 2, left: x * scale - d / 2, top: y * scale - d / 2 }, st]}
    />
  );
}

/** A little live map: an agent rides the route, a shopper walks to the store, or a table fills. */
export function MapMoment({ active, reduced, chips, modes, width }: MomentProps & { modes: MapMode[]; width: number }) {
  const { t } = useTranslation();
  const k = useCycle(active, modes.length, 3600, reduced);
  const mode = modes[k];
  const w = Math.min(MAP_W, width);
  const scale = w / MAP_W;
  const ride = useLoopClock(active && mode === 'delivery', 3200, reduced, 0.55);
  const walk = useLoopClock(active && mode === 'pickup', 2600, reduced, 0.7);
  const status =
    mode === 'delivery'
      ? t('roleIntro.moment.onWay', 'On its way')
      : mode === 'pickup'
        ? t('roleIntro.moment.readyPick', 'Ready to pick up')
        : t('roleIntro.moment.table', 'Table 4');

  return (
    <View style={s.stack}>
      <View style={[styles.map, { width: w, height: MAP_H * scale }]}>
        <Svg width={w} height={MAP_H * scale} viewBox={`0 0 ${MAP_W} ${MAP_H}`}>
          <Rect width={MAP_W} height={MAP_H} fill={P.tint} />
          <G fill="#D6E4F8">
            <Rect x={8} y={10} width={64} height={38} rx={6} />
            <Rect x={84} y={10} width={50} height={38} rx={6} />
            <Rect x={196} y={82} width={46} height={30} rx={6} />
            <Rect x={8} y={124} width={60} height={22} rx={6} />
            <Rect x={110} y={104} width={64} height={40} rx={6} />
            <Rect x={254} y={94} width={40} height={52} rx={6} />
            <Rect x={170} y={8} width={52} height={30} rx={6} />
          </G>
          <Path d="M0 60 L300 60 M78 0 L78 150 M182 0 L182 150 M0 98 L300 98" stroke="#FFFFFF" strokeWidth={7} fill="none" />
          {mode === 'delivery' ? (
            <>
              <Path d={ROUTE_D} fill="none" stroke={P.gold} strokeWidth={3.5} strokeLinecap="round" strokeDasharray="2 8" />
              <Circle cx={248} cy={36} r={13} fill={P.gold} />
            </>
          ) : null}
          {mode === 'eatIn' ? <Circle cx={150} cy={78} r={22} fill="#FFFFFF" stroke={P.blue} strokeWidth={2.5} /> : null}
          <Circle cx={48} cy={112} r={13} fill={P.blue} stroke="#FFFFFF" strokeWidth={2} />
        </Svg>
        {/* Icons sit on top of the SVG so they use the app's icon font. */}
        <View style={[styles.pin, { left: 48 * scale - 8, top: 112 * scale - 8 }]}>
          <Icon name="storefront" size={16} color="#FFFFFF" />
        </View>
        {mode === 'delivery' ? (
          <>
            <View style={[styles.pin, { left: 248 * scale - 8, top: 36 * scale - 8 }]}>
              <Icon name="home-map-marker" size={16} color={P.goldInk} />
            </View>
            <Mover clock={ride} segs={ROUTE} scale={scale} size={26}>
              <View style={styles.rider}>
                <Icon name="moped" size={14} color="#FFFFFF" />
              </View>
            </Mover>
          </>
        ) : null}
        {mode === 'pickup' ? (
          <>
            <Ring delay={0} active={active} reduced={reduced} scale={scale} />
            <Ring delay={900} active={active} reduced={reduced} scale={scale} />
            <Mover clock={walk} segs={WALK} scale={scale} size={16}>
              <View style={styles.walker} />
            </Mover>
          </>
        ) : null}
        {mode === 'eatIn' ? (
          <>
            {([[116, 78], [184, 78], [150, 44], [150, 112]] as Pt[]).map(([x, y], n) => (
              <Seat key={n} x={x} y={y} n={n} active={active} reduced={reduced} scale={scale} />
            ))}
            <View style={[styles.pin, { left: 150 * scale - 10, top: 78 * scale - 10, width: 20, height: 20 }]}>
              <Icon name="silverware-fork-knife" size={20} color={P.blue} />
            </View>
          </>
        ) : null}
        <View style={styles.status}>
          <View style={[styles.statusDot, { backgroundColor: mode === 'eatIn' ? P.gold : P.ok }]} />
          <Txt size={12} weight={700} color={P.blue3}>
            {status}
          </Txt>
        </View>
      </View>
      <MomentChips chips={chips} cur={k} active={active} reduced={reduced} />
    </View>
  );
}

const styles = StyleSheet.create({
  map: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 8,
    borderBottomRightRadius: 22,
    borderBottomLeftRadius: 8,
    overflow: 'hidden',
    backgroundColor: P.tint,
  },
  mover: { position: 'absolute', left: 0, top: 0, alignItems: 'center', justifyContent: 'center' },
  rider: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: P.blue,
    borderWidth: 2.5,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  walker: { width: 14, height: 14, borderRadius: 7, backgroundColor: P.gold, borderWidth: 2.5, borderColor: '#FFFFFF' },
  pin: { position: 'absolute', width: 16, height: 16, alignItems: 'center', justifyContent: 'center' },
  ring: { position: 'absolute', borderWidth: 2, borderColor: P.blue },
  seat: { position: 'absolute', backgroundColor: P.gold },
  status: {
    position: 'absolute',
    left: 10,
    top: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 8,
    paddingRight: 10,
    paddingVertical: 5,
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 11,
    borderTopRightRadius: 4,
    borderBottomRightRadius: 11,
    borderBottomLeftRadius: 4,
  },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
});

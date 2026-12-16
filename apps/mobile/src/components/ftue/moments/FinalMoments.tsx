import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withTiming } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { useTranslation } from 'react-i18next';
import { formatSampleFcfa, initialOf, storeDisplayName, cleanPersonalValue } from '@/constants/ftuePersonalize';
import type { RoleIntroTrack } from '@/constants/roleIntro';
import { Avatar, Card, Icon, P, Pill, Txt, styles as s, useSettleIn } from './primitives';

/** Text for the personalised card, also used by the live preview on the personalise step. */
export function useFinalCardTitle(track: RoleIntroTrack, value: string): string {
  const { t } = useTranslation();
  const v = cleanPersonalValue(value);
  if (track === 'client') {
    return v ? t('roleIntro.final.items', 'Items near {{city}}', { city: v }) : t('roleIntro.final.itemsFallback', 'Items near you');
  }
  if (track === 'agent') {
    return v
      ? t('roleIntro.final.agent', '{{name}}, your first delivery is waiting', { name: v })
      : t('roleIntro.final.agentFallback', 'Your first delivery is waiting');
  }
  const store = storeDisplayName(v);
  return store ? t('roleIntro.final.store', 'Chez {{name}}', { name: store }) : t('roleIntro.final.storeFallback', 'Your store');
}

function Awning({ width }: { width: number }) {
  const n = 8;
  const seg = 280 / n;
  return (
    <Svg width={width} height={34} viewBox="0 0 280 34" preserveAspectRatio="none">
      {Array.from({ length: n }).map((_, i) => (
        <Path
          key={i}
          d={`M${i * seg} 0 H${(i + 1) * seg} V18 Q${i * seg + seg / 2} 36 ${i * seg} 18 Z`}
          fill={i % 2 === 0 ? P.blue : P.gold}
        />
      ))}
    </Svg>
  );
}

function ShimmerTile({ n, active, reduced, icon }: { n: number; active: boolean; reduced: boolean; icon: string }) {
  const v = useSharedValue(0);
  useEffect(() => {
    cancelAnimation(v);
    if (!active || reduced) {
      v.value = 0;
      return;
    }
    v.value = withDelay(n * 200, withRepeat(withTiming(1, { duration: 1100, easing: Easing.inOut(Easing.quad) }), -1, true));
  }, [active, reduced, n, v]);
  const st = useAnimatedStyle(() => ({ backgroundColor: v.value > 0.5 ? '#F6F9FE' : P.tint, opacity: 0.75 + 0.25 * v.value }));
  return (
    <Animated.View style={[styles.tile, st]}>
      <Icon name={icon} size={20} color="#9DB6DE" />
    </Animated.View>
  );
}

function ListRow({ n, active, reduced, icon, name, price, dist, gold }: {
  n: number; active: boolean; reduced: boolean; icon: string; name: string; price: string; dist?: string; gold?: boolean;
}) {
  const enter = useSettleIn(active, reduced, 400 + n * 150);
  return (
    <Animated.View style={[styles.li, enter]}>
      <View style={[styles.liIc, gold ? { backgroundColor: P.gold } : null]}>
        <Icon name={icon} size={20} color={gold ? P.goldInk : P.blue} />
      </View>
      <View style={{ flex: 1 }}>
        <Txt size={13.5} weight={700} lines={2}>
          {name}
        </Txt>
        <Txt size={12} weight={600} color={gold ? P.mut : P.blue} lines={1}>
          {price}
        </Txt>
      </View>
      {dist ? (
        <Txt size={12} weight={700} color={gold ? P.ok : P.mut} style={{ marginLeft: 8 }}>
          {dist}
        </Txt>
      ) : null}
    </Animated.View>
  );
}

/**
 * The personalised last slide: their storefront, items near their city, or their first
 * delivery job. All amounts and items are illustrative.
 */
export function FinalMoment({ track, value, active, reduced }: { track: RoleIntroTrack; value: string; active: boolean; reduced: boolean }) {
  const { t, i18n } = useTranslation();
  const money = (n: number) => formatSampleFcfa(n, i18n.language || 'en');
  const title = useFinalCardTitle(track, value);
  const drop = useSettleIn(active, reduced, 80);

  if (track === 'client') {
    const fr = (i18n.language || '').startsWith('fr');
    const rows = [
      { icon: 'cart', name: t('roleIntro.moment.tote', 'Wax print tote'), price: money(12000), dist: '300 m' },
      { icon: 'shoe-sneaker', name: t('roleIntro.moment.shoes', 'Sneakers'), price: money(38000), dist: '650 m' },
      {
        icon: 'key-variant',
        name: t('roleIntro.moment.item', 'Portable speaker'),
        price: `${money(5000)} ${t('roleIntro.moment.perDay', '/ day')}`,
        dist: fr ? '1,1 km' : '1.1 km',
      },
    ];
    return (
      <Animated.View style={[s.stack, drop]} testID="ftue-final-card">
        <Card style={styles.rc}>
          <View style={[s.row, { gap: 11 }]}>
            <View style={styles.pin}>
              <Icon name="map-marker" size={18} color="#FFFFFF" />
            </View>
            <Txt size={16} weight={700} display style={{ flex: 1 }} lines={2}>
              {title}
            </Txt>
          </View>
          {rows.map((r, n) => (
            <ListRow key={n} n={n} active={active} reduced={reduced} {...r} />
          ))}
        </Card>
      </Animated.View>
    );
  }

  if (track === 'agent') {
    return (
      <Animated.View style={[s.stack, drop]} testID="ftue-final-card">
        <Card style={styles.rc}>
          <View style={[s.row, { gap: 11 }]}>
            <Avatar letter={initialOf(value, 'A')} />
            <Txt size={16} weight={700} display style={{ flex: 1 }} lines={2}>
              {title}
            </Txt>
          </View>
          <ListRow
            n={0}
            active={active}
            reduced={reduced}
            gold
            icon="moped"
            name={t('roleIntro.moment.job', 'Delivery job')}
            price="Akwa → Bonapriso"
            dist={`+${money(1500)}`}
          />
        </Card>
      </Animated.View>
    );
  }

  return (
    <Animated.View style={[s.stack, drop]} testID="ftue-final-card">
      <Card style={styles.sf}>
        <View style={styles.awning}>
          <Awning width={280} />
        </View>
        <View style={[s.row, { gap: 12, paddingHorizontal: 14, paddingTop: 10 }]}>
          <Avatar letter={initialOf(storeDisplayName(value), 'R')} size={48} />
          <View style={{ flex: 1, gap: 4 }}>
            <Txt size={17} weight={700} display lines={1}>
              {title}
            </Txt>
            <Pill label={t('roleIntro.final.open', 'Open')} bg="#E6F4F1" fg={P.ok} dot={P.ok} />
          </View>
        </View>
        <View style={[s.row, { gap: 8, padding: 14 }]}>
          {[0, 1, 2].map((n) => (
            <ShimmerTile key={n} n={n} active={active} reduced={reduced} icon={track === 'rent' ? 'key-variant' : 'shopping'} />
          ))}
        </View>
      </Card>
    </Animated.View>
  );
}

const corner = (a: number, b: number) => ({
  borderTopLeftRadius: a,
  borderTopRightRadius: b,
  borderBottomRightRadius: a,
  borderBottomLeftRadius: b,
});

const styles = StyleSheet.create({
  rc: { width: 288, padding: 14, gap: 10 },
  pin: { width: 42, height: 42, borderRadius: 21, backgroundColor: P.blue, alignItems: 'center', justifyContent: 'center' },
  li: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 9, paddingVertical: 7, backgroundColor: P.tint, ...corner(13, 5) },
  liIc: { width: 36, height: 36, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', ...corner(11, 4) },
  sf: { width: 280 },
  awning: { overflow: 'hidden', borderTopLeftRadius: 22, borderTopRightRadius: 8 },
  tile: { flex: 1, height: 50, alignItems: 'center', justifyContent: 'center', ...corner(12, 5) },
});

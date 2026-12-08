import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';
import { formatSampleFcfa, storeDisplayName } from '@/constants/ftuePersonalize';
import { FTUE_EASE, kf, useCountUp, useCycle, useLoopClock } from '../ftueMotion';
import {
  Avatar,
  Card,
  Icon,
  MomentChips,
  P,
  Pill,
  SpeakerArt,
  Swap,
  Txt,
  styles as s,
  useSettleIn,
  type MomentProps,
} from './primitives';

function useMoney() {
  const { i18n } = useTranslation();
  return (n: number) => formatSampleFcfa(n, i18n.language || 'en');
}

/** Flips the card in around Y each time `k` changes. */
function useFlip(k: number, reduced: boolean) {
  const v = useSharedValue(1);
  useEffect(() => {
    if (reduced) return;
    v.value = 0;
    v.value = withTiming(1, { duration: 520, easing: FTUE_EASE });
  }, [k, reduced, v]);
  return useAnimatedStyle(() => ({
    opacity: 0.4 + 0.6 * v.value,
    transform: [{ perspective: 700 }, { rotateY: `${(1 - v.value) * -80}deg` }],
  }));
}

// ---------------------------------------------------------------- business

export function BusinessChannelsMoment({ active, reduced, chips }: MomentProps) {
  const { t } = useTranslation();
  const money = useMoney();
  const k = useCycle(active, 3, 2700, reduced);
  const flip = useFlip(k, reduced);
  const tags = [chips[0], chips[1], chips[2]].map((c) => t(c.key, c.label));
  const perDay = t('roleIntro.moment.perDay', '/ day');
  const prices = [money(45000), `${money(5000)} ${perDay}`, money(45000)];
  return (
    <View style={s.stack}>
      <Animated.View style={flip}>
        <Card style={styles.pcard}>
          <View style={styles.pimg}>
            <SpeakerArt />
          </View>
          <View style={styles.pinfo}>
            <Pill label={tags[k]} bg={k === 2 ? P.blue : P.gold} fg={k === 2 ? '#FFFFFF' : P.goldInk} />
            <Txt size={15} weight={700} lines={1}>
              {t('roleIntro.moment.item', 'Portable speaker')}
            </Txt>
            <Txt size={14} weight={700} color={P.blue}>
              {prices[k]}
            </Txt>
          </View>
          {k === 2 ? (
            <View style={styles.globe}>
              <Icon name="earth" size={20} color="#FFFFFF" />
            </View>
          ) : null}
        </Card>
      </Animated.View>
      <MomentChips chips={chips} cur={k} active={active} reduced={reduced} />
    </View>
  );
}

export function BusinessPaidMoment({ active, reduced, chips, name }: MomentProps) {
  const { t } = useTranslation();
  const money = useMoney();
  const k = useCycle(active, 2, 3000, reduced, 1);
  const paid = k === 1;
  const notif = useSharedValue(paid ? 1 : 0);
  useEffect(() => {
    notif.value = reduced ? (paid ? 1 : 0) : withTiming(paid ? 1 : 0, { duration: 420, easing: FTUE_EASE });
  }, [paid, reduced, notif]);
  const notifStyle = useAnimatedStyle(() => ({
    opacity: notif.value,
    transform: [{ translateY: (1 - notif.value) * -18 }],
  }));
  const store = storeDisplayName(name);
  return (
    <View style={s.stack}>
      <View style={styles.paid}>
        <Animated.View style={notifStyle}>
          <Card style={styles.notif}>
            <View style={styles.notifIc}>
              <Icon name="cellphone-wireless" size={20} color={P.goldInk} />
            </View>
            <View>
              <Txt size={11.5} weight={600} color={P.mut}>
                {t(chips[0].key, chips[0].label)}
              </Txt>
              <Txt size={14} weight={700}>
                {t('roleIntro.moment.received', 'Received {{amount}}', { amount: money(15000) })}
              </Txt>
            </View>
          </Card>
        </Animated.View>
        <Card style={styles.order}>
          <View style={[s.row, { justifyContent: 'space-between' }]}>
            <View style={{ flexShrink: 1 }}>
              <Txt size={11.5} weight={600} color={P.mut} lines={1}>
                {store
                  ? t('roleIntro.final.store', 'Chez {{name}}', { name: store })
                  : t('roleIntro.moment.order', 'Order')}
              </Txt>
              <Txt size={15} weight={700}>
                {`${t('roleIntro.moment.order', 'Order')} #2041`}
              </Txt>
            </View>
            <Txt size={15} weight={700} color={P.blue}>
              {money(15000)}
            </Txt>
          </View>
          <Swap
            on={paid}
            reduced={reduced}
            style={{ alignSelf: 'flex-start' }}
            a={<Pill label={t('roleIntro.moment.pending', 'Pending')} bg={P.tint} fg={P.blue3} dot={P.gold} />}
            b={<Pill label={t('roleIntro.moment.paid', 'Paid')} bg={P.ok} fg="#FFFFFF" icon="check" />}
          />
        </Card>
      </View>
      <MomentChips chips={chips} cur={paid ? 0 : 1} active={active} reduced={reduced} />
    </View>
  );
}

// ---------------------------------------------------------------- agent

export function AgentJobMoment({ active, reduced, chips }: MomentProps) {
  const { t } = useTranslation();
  const money = useMoney();
  const k = useCycle(active, 2, 3000, reduced, 1);
  const enter = useSettleIn(active, reduced, 150);
  return (
    <View style={s.stack}>
      <View style={styles.jobWrap}>
        <View style={[styles.ghost, { top: 0, left: 22, right: 22, opacity: 0.35 }]} />
        <View style={[styles.ghost, { top: 7, left: 11, right: 11, opacity: 0.6 }]} />
        <Animated.View style={[{ marginTop: 14 }, enter]}>
          <Card style={styles.job}>
            <View style={[s.row, { gap: 10 }]}>
              <View style={styles.jobIc}>
                <Icon name="moped" size={18} color="#FFFFFF" />
              </View>
              <Txt size={14.5} weight={700} style={{ flex: 1 }} lines={2}>
                {t('roleIntro.moment.job', 'Delivery job')}
              </Txt>
              <Pill label={t('roleIntro.moment.distance', '1.2 km')} bg={P.tint} fg={P.blue3} />
            </View>
            <View style={[s.row, { gap: 6 }]}>
              <View style={[styles.stop, { backgroundColor: P.blue }]} />
              <Txt size={12.5} weight={600} color={P.mut}>
                Akwa
              </Txt>
              <View style={styles.dash} />
              <View style={[styles.stop, { backgroundColor: P.gold }]} />
              <Txt size={12.5} weight={600} color={P.mut}>
                Bonapriso
              </Txt>
            </View>
            <View style={[s.row, { justifyContent: 'space-between' }]}>
              <Txt size={16} weight={700} color={P.ok}>
                {`+${money(1500)}`}
              </Txt>
              <Swap
                on={k === 1}
                reduced={reduced}
                a={
                  <View style={[styles.mini, { backgroundColor: P.blue }]}>
                    <Txt size={13} weight={700} color="#FFFFFF">
                      {t('roleIntro.moment.accept', 'Accept')}
                    </Txt>
                  </View>
                }
                b={
                  <View style={[styles.mini, { backgroundColor: P.ok }]}>
                    <Icon name="check" size={13} color="#FFFFFF" />
                    <Txt size={13} weight={700} color="#FFFFFF">
                      {t('roleIntro.moment.accepted', 'Accepted')}
                    </Txt>
                  </View>
                }
              />
            </View>
          </Card>
        </Animated.View>
      </View>
      <MomentChips chips={chips} cur={k} active={active} reduced={reduced} />
    </View>
  );
}

export function AgentReferMoment({ active, reduced, chips }: MomentProps) {
  const { t } = useTranslation();
  const money = useMoney();
  const k = useCycle(active, 4, 1700, reduced, 3);
  const targets = [0, 1500, 4000, 6500];
  const v = useCountUp(targets[k], active, reduced);
  const sale = t('roleIntro.moment.sale', 'Sale');
  const rows = [
    { l: t('roleIntro.moment.newShop', 'New shop'), tag: t('roleIntro.moment.bonus', 'Bonus'), amt: 1500, icon: 'storefront' },
    { l: `${sale} #1`, tag: '', amt: 2500, icon: 'receipt' },
    { l: `${sale} #2`, tag: '', amt: 2500, icon: 'receipt' },
  ];
  return (
    <View style={s.stack}>
      <Card style={styles.ref}>
        <View style={[s.row, { gap: 10 }]}>
          <View style={styles.code}>
            <Txt size={10.5} weight={600} color={P.goldText}>
              {t('roleIntro.moment.yourCode', 'Your code')}
            </Txt>
            <Txt size={15} weight={700} display color={P.goldInk}>
              RS-4F7K
            </Txt>
          </View>
          <View style={{ flex: 1, alignItems: 'flex-end' }}>
            <Txt size={11} weight={600} color={P.mut}>
              {t('roleIntro.moment.commission', 'Commission')}
            </Txt>
            <Txt size={18} weight={700} display color={P.ok}>
              {`+${money(v)}`}
            </Txt>
          </View>
        </View>
        {rows.map((r, n) => (
          <ReferRow key={n} on={k > n} reduced={reduced} {...r} amount={`+${money(r.amt)}`} />
        ))}
      </Card>
      <MomentChips chips={chips} cur={k === 0 ? -1 : k % 2 === 1 ? 0 : 1} active={active} reduced={reduced} />
    </View>
  );
}

function ReferRow({ on, reduced, l, tag, icon, amount }: { on: boolean; reduced: boolean; l: string; tag: string; icon: string; amount: string }) {
  const v = useSharedValue(on ? 1 : 0);
  useEffect(() => {
    v.value = reduced ? (on ? 1 : 0) : withTiming(on ? 1 : 0, { duration: 380, easing: FTUE_EASE });
  }, [on, reduced, v]);
  const st = useAnimatedStyle(() => ({ opacity: 0.25 + 0.75 * v.value, transform: [{ translateX: (1 - v.value) * 10 }] }));
  return (
    <Animated.View style={[styles.refRow, st]}>
      <Icon name={icon} size={15} color={P.blue3} />
      <Txt size={12.5} weight={600} style={{ flex: 1 }} lines={2}>
        {l}
      </Txt>
      {tag ? <Pill label={tag} bg={P.gold} fg={P.goldInk} /> : null}
      <Txt size={12.5} weight={700} color={P.ok}>
        {amount}
      </Txt>
    </Animated.View>
  );
}

function Tile({ clock, n, color, icon }: { clock: SharedValue<number>; n: number; color: string; icon: string }) {
  const st = useAnimatedStyle(() => {
    const a = 0.04 + n * 0.06;
    const v = kf(clock.value, [a, a + 0.08, 0.92, 1], [0, 1, 1, 0]);
    return { opacity: v, transform: [{ scale: 0.6 + 0.4 * v }] };
  });
  return (
    <Animated.View style={[styles.tile, st]}>
      <Icon name={icon} size={24} color={color} />
    </Animated.View>
  );
}

export function AgentGrowMoment({ active, reduced, chips }: MomentProps) {
  const { t } = useTranslation();
  const clock = useLoopClock(active, 6400, reduced, 0.8);
  const k = useCycle(active, 2, 3200, reduced, 1);
  const cols = [P.blue2, P.gold, P.blue3, '#8FB3EA', P.gold, P.blue2];
  const icons = ['shopping', 'tag', 'package-variant-plus'];
  const first = useAnimatedStyle(() => {
    const v = kf(clock.value, [0.5, 0.58, 0.92, 1], [0, 1, 1, 0]);
    return { opacity: v, transform: [{ translateY: (1 - v) * 12 }, { scale: 0.9 + 0.1 * v }] };
  });
  return (
    <View style={s.stack}>
      <Card style={styles.grow}>
        <View style={styles.grid}>
          {cols.map((c, n) => (
            <Tile key={n} clock={clock} n={n} color={c} icon={icons[n % 3]} />
          ))}
        </View>
        <Animated.View style={[styles.first, first]}>
          <View style={styles.firstIc}>
            <Icon name="check-circle" size={20} color="#FFFFFF" />
          </View>
          <Txt size={14} weight={700}>
            {t('roleIntro.moment.firstOrder', 'First order')}
          </Txt>
        </Animated.View>
      </Card>
      <MomentChips chips={chips} cur={k} active={active} reduced={reduced} />
    </View>
  );
}

// ---------------------------------------------------------------- rent

function Shot({ clock, n }: { clock: SharedValue<number>; n: number }) {
  const at = 0.08 + n * 0.1;
  const img = useAnimatedStyle(() => {
    const v = kf(clock.value, [at, at + 0.04, 0.94, 1], [0, 1, 1, 0]);
    return { opacity: v, transform: [{ scale: 0.8 + 0.2 * v }] };
  });
  const flash = useAnimatedStyle(() => ({ opacity: kf(clock.value, [at - 0.01, at, at + 0.05], [0, 0.9, 0]) }));
  return (
    <View style={styles.shot}>
      <Icon name="camera" size={22} color="#9DB6DE" />
      <Animated.View style={[StyleSheet.absoluteFill, styles.shotImg, img]}>
        <SpeakerArt size={44} />
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, styles.flash, flash]} />
    </View>
  );
}

export function RentListMoment({ active, reduced, chips }: MomentProps) {
  const { t } = useTranslation();
  const money = useMoney();
  const clock = useLoopClock(active, 6600, reduced, 0.85);
  const k = useCycle(active, 2, 3300, reduced, 1);
  const price = `${money(5000)} ${t('roleIntro.moment.perDay', '/ day')}`;
  const typed = useAnimatedStyle(() => ({ width: `${kf(clock.value, [0.4, 0.56], [0, 100])}%` }));
  const caret = useAnimatedStyle(() => ({ opacity: clock.value > 0.38 && clock.value < 0.62 ? 1 : 0 }));
  return (
    <View style={s.stack}>
      <Card style={styles.rl}>
        <View style={[s.row, { gap: 8 }]}>
          {[0, 1, 2].map((n) => (
            <Shot key={n} clock={clock} n={n} />
          ))}
        </View>
        <View style={styles.field}>
          <Txt size={11} weight={700} color={P.blue3}>
            {t(chips[1].key, chips[1].label)}
          </Txt>
          <View style={[s.row, { marginTop: 2 }]}>
            <Animated.View style={[styles.typed, typed]}>
              <Txt size={16} weight={700} display lines={1} style={styles.typedText}>
                {price}
              </Txt>
            </Animated.View>
            <Animated.View style={[styles.caret, caret]} />
          </View>
        </View>
      </Card>
      <MomentChips chips={chips} cur={k} active={active} reduced={reduced} />
    </View>
  );
}

export function RentAcceptMoment({ active, reduced, chips }: MomentProps) {
  const { t } = useTranslation();
  const k = useCycle(active, 2, 3000, reduced, 1);
  return (
    <View style={s.stack}>
      <Card style={styles.req}>
        <View style={[s.row, { gap: 10 }]}>
          <Avatar letter="A" size={38} bg={P.tint} fg={P.blue} />
          <View style={{ flex: 1 }}>
            <Txt size={14} weight={700}>
              Ama K.
            </Txt>
            <Txt size={12} weight={500} color={P.mut} lines={1}>
              {t('roleIntro.moment.item', 'Portable speaker')}
            </Txt>
          </View>
          <Pill label={t('roleIntro.moment.dates', 'Dec 12 – 14')} bg={P.tint} fg={P.blue3} />
        </View>
        <Swap
          on={k === 1}
          reduced={reduced}
          a={
            <View style={[s.row, { gap: 8 }]}>
              <View style={[styles.btn2, { backgroundColor: P.tint }]}>
                <Txt size={13.5} weight={700} color={P.blue3}>
                  {t('roleIntro.moment.decline', 'Decline')}
                </Txt>
              </View>
              <View style={[styles.btn2, { backgroundColor: P.blue }]}>
                <Txt size={13.5} weight={700} color="#FFFFFF">
                  {t('roleIntro.moment.accept', 'Accept')}
                </Txt>
              </View>
            </View>
          }
          b={
            <View style={[styles.accepted]}>
              <Icon name="check-circle" size={18} color="#FFFFFF" />
              <Txt size={13.5} weight={700} color="#FFFFFF">
                {t('roleIntro.moment.accepted', 'Accepted')}
              </Txt>
            </View>
          }
        />
      </Card>
      <MomentChips chips={chips} cur={k} active={active} reduced={reduced} />
    </View>
  );
}

function Say({ clock, from, to, label }: { clock: SharedValue<number>; from: number; to: number; label: string }) {
  const st = useAnimatedStyle(() => {
    const v = kf(clock.value, [from, from + 0.04, to - 0.04, to], [0, 1, 1, 0]);
    return { opacity: v, transform: [{ translateY: (1 - v) * 6 }] };
  });
  return (
    <Animated.View style={[styles.say, st]}>
      <Pill label={label} bg="#FFFFFF" fg={P.blue3} />
    </Animated.View>
  );
}

export function RentHandoverMoment({ active, reduced, chips, width }: MomentProps & { width: number }) {
  const { t } = useTranslation();
  const clock = useLoopClock(active, 6400, reduced, 0.45);
  const k = useCycle(active, 2, 3200, reduced, 0);
  const w = Math.min(290, width);
  const travel = w - 110;
  const rider = useAnimatedStyle(() => ({
    transform: [{ translateX: kf(clock.value, [0.05, 0.3, 0.6, 0.85], [0, travel, travel, 0]) }],
  }), [travel]);
  const key = useAnimatedStyle(() => ({ opacity: kf(clock.value, [0.03, 0.06, 0.85, 0.88], [0, 1, 1, 0]) }));
  return (
    <View style={s.stack}>
      <View style={[styles.ho, { width: w }]}>
        <View style={styles.hoLine} />
        <View style={styles.hoStore}>
          <Icon name="storefront" size={22} color="#FFFFFF" />
        </View>
        <Animated.View style={[styles.hoRider, rider]}>
          <Avatar letter="A" size={40} bg="#FFFFFF" fg={P.blue} />
          <Animated.View style={[styles.hoKey, key]}>
            <Icon name="key-variant" size={15} color={P.goldInk} />
          </Animated.View>
        </Animated.View>
        <View style={styles.saySlot}>
          <Say clock={clock} from={0.02} to={0.3} label={t('roleIntro.moment.pickup', 'Pickup')} />
          <Say clock={clock} from={0.3} to={0.6} label={t('roleIntro.moment.rentalStarted', 'Rental started')} />
          <Say clock={clock} from={0.82} to={1} label={t('roleIntro.moment.returned', 'Returned')} />
        </View>
      </View>
      <MomentChips chips={chips} cur={k} active={active} reduced={reduced} />
    </View>
  );
}

// ---------------------------------------------------------------- client

function NearCard({ n, active, reduced, hot, icon, iconColor, name, price, badge }: {
  n: number; active: boolean; reduced: boolean; hot: boolean; icon: string; iconColor: string; name: string; price: string; badge?: boolean;
}) {
  const enter = useSettleIn(active, reduced, 150 + n * 140);
  const lift = useSharedValue(hot ? 1 : 0);
  useEffect(() => {
    lift.value = reduced ? (hot ? 1 : 0) : withTiming(hot ? 1 : 0, { duration: 300, easing: FTUE_EASE });
  }, [hot, reduced, lift]);
  const st = useAnimatedStyle(() => ({ transform: [{ translateY: -6 * lift.value }] }));
  return (
    <Animated.View style={[{ flex: 1 }, enter]}>
      <Animated.View style={st}>
        <Card style={[styles.ncard, hot ? styles.ncardHot : null]}>
          <View style={styles.nimg}>
            <Icon name={icon} size={26} color={iconColor} />
            {badge ? (
              <View style={styles.nb}>
                <Icon name="airplane" size={11} color="#FFFFFF" />
              </View>
            ) : null}
          </View>
          <Txt size={12} weight={700} lines={2}>
            {name}
          </Txt>
          <Txt size={11} weight={600} color={P.blue} lines={2}>
            {price}
          </Txt>
        </Card>
      </Animated.View>
    </Animated.View>
  );
}

export function ClientNearbyMoment({ active, reduced, chips, city, width }: MomentProps & { width: number }) {
  const { t } = useTranslation();
  const money = useMoney();
  const k = useCycle(active, 3, 2400, reduced, 0);
  const perDay = t('roleIntro.moment.perDay', '/ day');
  const cards = [
    { icon: 'cart', color: P.blue3, name: t('roleIntro.moment.tote', 'Wax print tote'), price: money(12000) },
    { icon: 'key-variant', color: P.blue, name: t('roleIntro.moment.item', 'Portable speaker'), price: `${money(5000)} ${perDay}` },
    { icon: 'shoe-sneaker', color: P.goldText, name: t('roleIntro.moment.shoes', 'Sneakers'), price: money(38000), badge: true },
  ];
  return (
    <View style={s.stack}>
      <View style={{ width: Math.min(300, width), gap: 10, alignItems: 'center' }}>
        <Pill label={t('roleIntro.moment.near', 'Near {{city}}', { city: city || 'Douala' })} bg={P.gold} fg={P.goldInk} icon="map-marker" />
        <View style={[s.row, { gap: 8, alignSelf: 'stretch' }]}>
          {cards.map((c, n) => (
            <NearCard key={n} n={n} active={active} reduced={reduced} hot={k === n} icon={c.icon} iconColor={c.color} name={c.name} price={c.price} badge={c.badge} />
          ))}
        </View>
      </View>
      <MomentChips chips={chips} cur={k} active={active} reduced={reduced} />
    </View>
  );
}

export function ClientPayMoment({ active, reduced, chips }: MomentProps) {
  const { t } = useTranslation();
  const money = useMoney();
  const sel = useCycle(active, 2, 3000, reduced, 0);
  const paid = useCycle(active, 2, 1500, reduced, 1) === 1;
  const opts = [
    { icon: 'cellphone-wireless', chip: chips[0] },
    { icon: 'credit-card-outline', chip: chips[1] },
  ];
  return (
    <View style={s.stack}>
      <Card style={styles.sheet}>
        <View style={[s.row, { justifyContent: 'space-between' }]}>
          <Txt size={12.5} weight={600} color={P.mut}>
            {t('roleIntro.moment.total', 'Total')}
          </Txt>
          <Txt size={17} weight={700} display>
            {money(15000)}
          </Txt>
        </View>
        {opts.map((o, n) => (
          <View key={n} style={[styles.opt, sel === n ? styles.optSel : null]}>
            <Icon name={o.icon} size={18} color={P.blue3} />
            <Txt size={13.5} weight={600} style={{ flex: 1 }}>
              {t(o.chip.key, o.chip.label)}
            </Txt>
            <View style={[styles.radio, sel === n ? styles.radioOn : null]} />
          </View>
        ))}
        <Swap
          on={paid}
          reduced={reduced}
          a={
            <View style={[styles.payBtn, { backgroundColor: P.blue }]}>
              <Txt size={14.5} weight={700} color="#FFFFFF">
                {t('roleIntro.moment.pay', 'Pay')}
              </Txt>
            </View>
          }
          b={
            <View style={[styles.payBtn, { backgroundColor: P.ok }]}>
              <Icon name="check" size={16} color="#FFFFFF" />
              <Txt size={14.5} weight={700} color="#FFFFFF">
                {t('roleIntro.moment.paid', 'Paid')}
              </Txt>
            </View>
          }
        />
      </Card>
      <MomentChips chips={chips} cur={sel} active={active} reduced={reduced} />
    </View>
  );
}

const corner = (a: number, b: number) => ({
  borderTopLeftRadius: a,
  borderTopRightRadius: b,
  borderBottomRightRadius: a,
  borderBottomLeftRadius: b,
});

const styles = StyleSheet.create({
  pcard: { width: 262, height: 122, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 },
  pimg: { width: 92, height: 96, backgroundColor: P.tint, alignItems: 'center', justifyContent: 'center', ...corner(14, 5) },
  pinfo: { flex: 1, gap: 6 },
  globe: {
    position: 'absolute',
    right: -10,
    top: -10,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: P.blue2,
    borderWidth: 3,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  paid: { width: 270, gap: 10 },
  notif: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 10, ...corner(18, 7) },
  notifIc: { width: 36, height: 36, backgroundColor: P.gold, alignItems: 'center', justifyContent: 'center', ...corner(12, 5) },
  order: { paddingHorizontal: 14, paddingVertical: 12, gap: 10, ...corner(18, 7) },
  jobWrap: { width: 272, height: 150 },
  ghost: { position: 'absolute', height: 40, backgroundColor: '#FFFFFF', ...corner(20, 8) },
  job: { padding: 14, gap: 10, ...corner(20, 8) },
  jobIc: { width: 32, height: 32, backgroundColor: P.blue, alignItems: 'center', justifyContent: 'center', ...corner(11, 4) },
  stop: { width: 8, height: 8, borderRadius: 4 },
  dash: { flex: 1, height: 0, borderTopWidth: 2, borderColor: P.line, borderStyle: 'dashed', marginHorizontal: 2 },
  mini: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 14, paddingVertical: 8, ...corner(11, 4) },
  ref: { width: 280, padding: 14, gap: 8 },
  code: { backgroundColor: P.gold, paddingHorizontal: 10, paddingVertical: 6, ...corner(12, 5) },
  refRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 9, paddingVertical: 6, backgroundColor: P.tint, ...corner(11, 4) },
  grow: { width: 270, padding: 14, gap: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: { width: 72, height: 44, backgroundColor: P.tint, alignItems: 'center', justifyContent: 'center', ...corner(12, 5) },
  first: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10, paddingVertical: 8, backgroundColor: '#E6F4F1', ...corner(13, 5) },
  firstIc: { width: 30, height: 30, borderRadius: 15, backgroundColor: P.ok, alignItems: 'center', justifyContent: 'center' },
  rl: { width: 270, padding: 14, gap: 12 },
  shot: { flex: 1, height: 70, backgroundColor: P.tint, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', ...corner(13, 5) },
  shotImg: { alignItems: 'center', justifyContent: 'center', backgroundColor: P.tint },
  flash: { backgroundColor: '#FFFFFF' },
  field: { borderWidth: 2, borderColor: P.line, paddingHorizontal: 12, paddingVertical: 8, ...corner(14, 5) },
  typed: { overflow: 'hidden' },
  typedText: { width: 220 },
  caret: { width: 2, height: 18, backgroundColor: P.blue, marginLeft: 1 },
  req: { width: 280, padding: 14, gap: 14 },
  btn2: { flex: 1, alignItems: 'center', paddingVertical: 10, ...corner(12, 5) },
  accepted: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, alignSelf: 'stretch', paddingVertical: 10, backgroundColor: P.ok, ...corner(12, 5) },
  ho: { height: 132, justifyContent: 'center' },
  hoLine: { position: 'absolute', left: 30, right: 20, top: 66, height: 0, borderTopWidth: 3, borderColor: 'rgba(245,185,30,0.8)', borderStyle: 'dashed' },
  hoStore: { position: 'absolute', left: 4, top: 42, width: 48, height: 48, backgroundColor: P.blue3, borderWidth: 3, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', ...corner(16, 6) },
  hoRider: { position: 'absolute', left: 60, top: 46, flexDirection: 'row', alignItems: 'center' },
  hoKey: { width: 26, height: 26, borderRadius: 13, backgroundColor: P.gold, alignItems: 'center', justifyContent: 'center', marginLeft: -8, marginTop: -18, borderWidth: 2, borderColor: '#FFFFFF' },
  saySlot: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 30, alignItems: 'center' },
  say: { position: 'absolute' },
  ncard: { padding: 8, gap: 4, ...corner(16, 6) },
  ncardHot: { borderWidth: 2, borderColor: P.gold },
  nimg: { height: 56, backgroundColor: P.tint, alignItems: 'center', justifyContent: 'center', ...corner(11, 4) },
  nb: { position: 'absolute', right: 4, top: 4, width: 18, height: 18, borderRadius: 9, backgroundColor: P.gold, alignItems: 'center', justifyContent: 'center' },
  sheet: { width: 270, padding: 14, gap: 8 },
  opt: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 11, paddingVertical: 9, borderWidth: 2, borderColor: P.line, ...corner(13, 5) },
  optSel: { borderColor: P.blue, backgroundColor: P.tint },
  radio: { width: 16, height: 16, borderRadius: 8, borderWidth: 2, borderColor: P.line },
  radioOn: { borderColor: P.blue, borderWidth: 5 },
  payBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, alignSelf: 'stretch', paddingVertical: 11, marginTop: 2, ...corner(13, 5) },
});

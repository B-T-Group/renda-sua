import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../contexts/ThemeContext';
import { fontFamily } from '../../theme/fonts';
import {
  bonusCountdown,
  bonusCountryKey,
  bonusInitials,
  bonusLocale,
  bonusReasonKey,
  bonusRejectionLines,
  bonusRejectionText,
  bonusStepIndex,
  effectiveState,
  formatBonusAmount,
  formatBonusDate,
  formatBonusShortDate,
  formatBonusTime,
  type BonusDetail,
  type BonusPersona,
  type BonusReferral,
} from '../../utils/referralBonus';

type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];
type Vars = Record<string, string | number>;

export interface ReferralBonusViewProps {
  detail: BonusDetail;
  now: number;
  copied: boolean;
  onCopy: () => void;
  onShareWhatsapp: () => void;
  onShare: () => void;
  onRemind: (referral: BonusReferral) => void;
  onEditPhone: () => void;
  /** Persona the user is currently viewing the app as; agent-only commission copy is hidden in business mode. */
  viewingAs?: BonusPersona;
}

function useCopy(detail: BonusDetail, now: number, viewingAs?: BonusPersona) {
  const { t, i18n } = useTranslation();
  const c = detail.campaign;
  const locale = bonusLocale(i18n.language);
  const biz = c.persona === 'business';
  // The API reports 'agent' whenever the user has an active agent row, even while they view the app as a business.
  const showAgentCommission = c.persona === 'agent' && viewingAs !== 'business';
  const base: Vars = {
    amount: formatBonusAmount(c.amount, c.currency, locale),
    deadline: formatBonusDate(c.endsAt, c.timezone, locale),
    time: formatBonusTime(c.endsAt, c.timezone, locale),
    n: c.minItems,
    max: c.maxPerReferrer ?? 0,
    code: detail.referralCode ?? '',
  };
  const tr = (key: string, vars?: Vars) => String(t('referralBonus.' + key, { ...base, ...vars }));
  const forWho = (key: string) => tr(biz ? key + 'Biz' : key);
  const items = (key: string) => tr(c.minItems === 1 ? key + 'One' : key);
  return { t, tr, forWho, items, locale, biz, showAgentCommission, c, amount: String(base.amount), ...effectiveState(c, now) };
}
type Copy = ReturnType<typeof useCopy>;

export function Card({ children, tint, testID }: { children: React.ReactNode; tint?: string; testID?: string }) {
  const { colors, borderRadius } = useTheme();
  return (
    <View
      testID={testID}
      style={[styles.card, { backgroundColor: tint ?? colors.surface, borderColor: colors.divider, borderRadius: borderRadius.lg }]}
    >
      {children}
    </View>
  );
}

export function Heading({ children }: { children: React.ReactNode }) {
  const { colors } = useTheme();
  return (
    <Text accessibilityRole="header" style={[styles.heading, { color: colors.text.primary }]}>
      {children}
    </Text>
  );
}

export function Title({ children, color }: { children: React.ReactNode; color?: string }) {
  const { colors } = useTheme();
  return <Text style={[styles.title, { color: color ?? colors.text.primary }]}>{children}</Text>;
}

export function Body({ children, color }: { children: React.ReactNode; color?: string }) {
  const { colors } = useTheme();
  return <Text style={[styles.body, { color: color ?? colors.text.secondary }]}>{children}</Text>;
}

export function Action({ label, icon, onPress, kind = 'primary', testID, grow }: {
  label: string; icon?: IconName; onPress: () => void; kind?: 'primary' | 'soft' | 'plain' | 'link'; testID?: string; grow?: boolean;
}) {
  const { colors, borderRadius } = useTheme();
  const bg = kind === 'primary' ? colors.primary.main : kind === 'soft' ? colors.primaryTint : kind === 'plain' ? colors.surface : 'transparent';
  const fg = kind === 'primary' ? colors.primary.contrast : colors.primary.main;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.action,
        { backgroundColor: bg, borderRadius: borderRadius.button, opacity: pressed ? 0.75 : 1 },
        kind === 'link' ? styles.link : null,
        grow ? styles.grow : { alignSelf: 'flex-start' },
      ]}
    >
      {icon ? <MaterialCommunityIcons name={icon} size={18} color={fg} /> : null}
      <Text style={[styles.actionText, { color: fg }]}>{label}</Text>
    </Pressable>
  );
}

function Hero({ copy, now }: { copy: Copy; now: number }) {
  const { colors, borderRadius } = useTheme();
  const { tr, forWho, c, state, endReason, locale } = copy;
  const left = bonusCountdown(c.endsAt, now);
  const endedKey = endReason === 'budget_exhausted' ? 'endedBudget' : endReason === 'stopped' ? 'endedStopped' : 'endedExpired';
  return (
    <View style={[styles.hero, { backgroundColor: colors.primary.dark, borderRadius: borderRadius.lg }]}>
      <View style={[styles.tag, { backgroundColor: colors.accent.main }]}>
        <MaterialCommunityIcons name="gift-outline" size={14} color={colors.accent.ink} />
        <Text style={[styles.tagText, { color: colors.accent.ink }]}>
          {tr(state === 'ended' ? 'tagEnded' : state === 'scheduled' ? 'tagScheduled' : 'tag')}
        </Text>
      </View>
      <Text style={styles.amount}>{copy.amount}</Text>
      <Body color="#FFFFFF">{forWho('perBusiness')}</Body>
      {state === 'live' ? (
        <View style={{ gap: 8 }}>
          <Body color="#DCE7F8">{tr('endsIn')}</Body>
          <View style={styles.row}>
            {(['days', 'hours', 'minutes'] as const).map((unit) => (
              <View key={unit} style={styles.clock}>
                <Text style={styles.clockValue}>{left[unit]}</Text>
                <Text style={styles.clockUnit}>{tr(unit)}</Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}
      <Body color="#FFFFFF">
        {state === 'ended'
          ? tr(endedKey)
          : state === 'scheduled'
            ? tr('startsOn', { date: formatBonusDate(c.startsAt, c.timezone, locale) })
            : tr('deadline')}
      </Body>
      {copy.showAgentCommission ? (
        <View style={[styles.row, styles.heroNote]} testID="bonus-agent-extra">
          <MaterialCommunityIcons name="plus" size={16} color="#FFFFFF" />
          <View style={styles.grow}><Body color="#FFFFFF">{tr('agentExtra')}</Body></View>
        </View>
      ) : null}
    </View>
  );
}

function CodeCard({ copy, code, p }: { copy: Copy; code: string; p: ReferralBonusViewProps }) {
  const { colors, borderRadius } = useTheme();
  return (
    <Card>
      <Body>{copy.tr('yourCode')}</Body>
      <View style={[styles.codeBox, { borderColor: colors.borderStrong, backgroundColor: colors.pageBackground }]}>
        <Text selectable style={[styles.code, { color: colors.text.primary }]}>{code}</Text>
        <Action testID="bonus-copy" kind="soft" icon={p.copied ? 'check' : 'content-copy'} label={copy.tr(p.copied ? 'copied' : 'copy')} onPress={p.onCopy} />
      </View>
      <View style={styles.row}>
        <Action testID="bonus-whatsapp" grow icon="whatsapp" label={copy.tr('shareWhatsapp')} onPress={p.onShareWhatsapp} />
        <Pressable
          testID="bonus-share"
          accessibilityRole="button"
          accessibilityLabel={copy.tr('shareMore')}
          onPress={p.onShare}
          style={[styles.iconAction, { borderColor: colors.borderStrong, borderRadius: borderRadius.button }]}
        >
          <MaterialCommunityIcons name="share-variant" size={20} color={colors.text.primary} />
        </Pressable>
      </View>
    </Card>
  );
}

function Steps({ copy }: { copy: Copy }) {
  const { colors } = useTheme();
  const { tr, items } = copy;
  const steps = [[tr('step1Title'), tr('step1Body')], [tr('step2Title'), tr('step2Body')], [items('step3Title'), tr('step3Body')]];
  return (
    <View style={{ gap: 16 }}>
      {steps.map(([title, body], i) => (
        <View key={i} style={styles.step}>
          <View style={[styles.dot, { backgroundColor: colors.primaryTint }]}>
            <Text style={[styles.title, { color: colors.primary.main }]}>{i + 1}</Text>
          </View>
          <View style={styles.grow}><Title>{title}</Title><Body>{body}</Body></View>
        </View>
      ))}
      <View style={styles.step}>
        <View style={[styles.dot, { backgroundColor: colors.cta.main }]}>
          <MaterialCommunityIcons name="wallet-outline" size={16} color={colors.cta.contrast} />
        </View>
        <View style={[styles.grow, styles.note, { backgroundColor: colors.successTint }]}>
          <Title color={colors.success.dark}>{tr('rewardTitle')}</Title>
          <Body color={colors.text.primary}>{tr('rewardBody')}</Body>
        </View>
      </View>
      <View style={styles.row}>
        <MaterialCommunityIcons name="calendar-clock" size={18} color={colors.accent.text} />
        <View style={styles.grow}><Title color={colors.accent.text}>{tr('doBy')}</Title></View>
      </View>
    </View>
  );
}

function Collapsible({ title, children, initiallyOpen = false, testID }: { title: string; children: React.ReactNode; initiallyOpen?: boolean; testID?: string }) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(initiallyOpen);
  return (
    <View>
      <Pressable testID={testID} accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} style={styles.toggle}>
        <View style={styles.grow}><Title>{title}</Title></View>
        <MaterialCommunityIcons name={open ? 'chevron-up' : 'chevron-down'} size={20} color={colors.text.secondary} />
      </Pressable>
      {open ? <View style={{ paddingBottom: 12 }}>{children}</View> : null}
    </View>
  );
}

function Payout({ copy, phone, onEdit }: { copy: Copy; phone: string | null; onEdit: () => void }) {
  const { colors } = useTheme();
  if (phone) {
    return (
      <Card>
        <View style={styles.row}>
          <MaterialCommunityIcons name="cellphone" size={24} color={colors.cta.main} />
          <View style={styles.grow}><Title>{copy.tr('paidTo')}</Title><Body>{phone}</Body></View>
          <Action testID="bonus-phone" kind="link" label={copy.tr('change')} onPress={onEdit} />
        </View>
      </Card>
    );
  }
  return (
    <Card tint={colors.warningTint}>
      <View style={styles.row}>
        <MaterialCommunityIcons name="cellphone" size={20} color={colors.accent.text} />
        <View style={styles.grow}><Title>{copy.tr('addPhoneTitle')}</Title></View>
      </View>
      <Body color={colors.text.primary}>{copy.tr('addPhoneBody')}</Body>
      <Action testID="bonus-phone" kind="plain" label={copy.tr('addPhone')} onPress={onEdit} />
    </Card>
  );
}

function statusOf(r: BonusReferral, copy: Copy): { title: string; body: string; tone: 'plain' | 'good' | 'bad' } {
  const { tr, t, c } = copy;
  if (r.payoutStatus === 'paid') return { title: tr('paidTitle'), body: tr('paidBody'), tone: 'good' };
  if (r.payoutStatus === 'wallet') return { title: tr('walletTitle'), body: tr('walletBody'), tone: 'good' };
  if (r.payoutStatus === 'processing') return { title: tr('processingTitle'), body: tr('processingBody'), tone: 'good' };
  if (r.stage === 'ineligible') {
    const why = bonusRejectionText(bonusRejectionLines(r, (k) => String(t(k))));
    return { title: tr(r.reason === 'rejected' ? 'rejectedTitle' : 'ineligibleTitle'), body: why || String(t(bonusReasonKey(r.reason))), tone: 'bad' };
  }
  if (copy.state === 'ended') return { title: tr('missedTitle'), body: tr('missedBody'), tone: 'plain' };
  if (r.stage === 'contract') {
    return { title: tr('needContract'), body: tr('needBody'), tone: 'plain' };
  }
  if (r.stage === 'items') {
    const left = Math.max(0, c.minItems - r.approvedItems);
    return { title: tr('itemsProgress', { done: r.approvedItems }), body: tr(left === 1 ? 'itemsLeftOne' : 'itemsLeft', { left }), tone: 'plain' };
  }
  return { title: tr('reviewTitle'), body: tr('reviewBody'), tone: 'plain' };
}

function ReferralCard({ r, copy, onRemind }: { r: BonusReferral; copy: Copy; onRemind: (r: BonusReferral) => void }) {
  const { colors } = useTheme();
  const { tr, c } = copy;
  const status = statusOf(r, copy);
  const at = bonusStepIndex(r);
  const labels = [tr('pSigned'), tr('pContract'), copy.items('pItems'), tr('pPaid')];
  const live = copy.state === 'live';
  const bg = status.tone === 'good' ? colors.successTint : status.tone === 'bad' ? colors.errorTint : colors.pageBackground;
  return (
    <Card testID={'bonus-referral-' + r.businessId}>
      <View style={styles.row}>
        <View style={[styles.avatar, { backgroundColor: colors.primaryTint }]}>
          <Text style={[styles.title, { color: colors.primary.main }]}>{bonusInitials(r.businessName)}</Text>
        </View>
        <View style={styles.grow}>
          <Title>{r.businessName}</Title>
          <Body>{tr('joined', { date: formatBonusShortDate(r.signedUpAt, c.timezone, copy.locale) })}</Body>
        </View>
      </View>
      {r.stage !== 'ineligible' ? (
        <View style={styles.track}>
          {labels.map((label, i) => {
            const done = i < at;
            const current = i === at && (live || !!r.payoutStatus);
            return (
              <View key={i} style={styles.trackStep}>
                <View style={[styles.trackDot, { backgroundColor: done ? colors.cta.main : current ? colors.accent.main : colors.surface, borderColor: done ? colors.cta.main : current ? colors.accent.main : colors.borderStrong }]}>
                  {done ? <MaterialCommunityIcons name="check" size={14} color={colors.cta.contrast} /> : (
                    <Text style={[styles.small, { color: current ? colors.accent.ink : colors.text.secondary }]}>{i + 1}</Text>
                  )}
                </View>
                <Text style={[styles.small, styles.center, { color: current ? colors.text.primary : colors.text.secondary }]}>{label}</Text>
              </View>
            );
          })}
        </View>
      ) : null}
      <View style={[styles.note, { backgroundColor: bg, gap: 4 }]}>
        <Title>{status.title}</Title>
        {r.stage === 'items' && live ? (
          <View style={[styles.bar, { backgroundColor: colors.divider }]}>
            <View style={{ width: (Math.min(100, (r.approvedItems / c.minItems) * 100) + '%') as '50%', height: 6, backgroundColor: colors.cta.main }} />
          </View>
        ) : null}
        <Body>{status.body}</Body>
      </View>
      {live && r.reminderPhone ? <Action kind="link" icon="bell-outline" label={tr('reminder')} onPress={() => onRemind(r)} /> : null}
    </Card>
  );
}

export function ReferralBonusView(p: ReferralBonusViewProps) {
  const { colors } = useTheme();
  const { detail, now } = p;
  const copy = useCopy(detail, now, p.viewingAs);
  const { tr, forWho, c, state } = copy;
  const open = state !== 'ended';
  const hasReferrals = detail.referrals.length > 0;
  const faqs: [string, string][] = [
    [tr('q1'), tr('a1')],
    [tr('q2'), tr('a2')],
    [tr('q3'), tr(c.maxPerReferrer ? 'a3' : 'a3Open')],
    [tr('q4'), tr(copy.biz ? 'a4Biz' : 'a4', { country: String(copy.t(bonusCountryKey(c.countryCode))) })],
  ];
  if (copy.showAgentCommission) faqs.push([tr('q5'), tr('a5')]);

  const how = open ? (
    <View style={{ gap: 12 }}>
      <View style={{ gap: 4 }}><Heading>{tr('howTitle')}</Heading><Body>{forWho('howIntro')}</Body></View>
      <Card><Steps copy={copy} /></Card>
    </View>
  ) : null;
  const payout = open ? <Payout copy={copy} phone={detail.payoutPhone} onEdit={p.onEditPhone} /> : null;
  const counter = c.maxPerReferrer
    ? tr(c.maxPerReferrer === 1 ? 'counterOne' : 'counter', { earned: detail.earnedCount })
    : detail.earnedAmount > 0
      ? tr('earnedTotal', { amount: formatBonusAmount(detail.earnedAmount, c.currency, copy.locale) })
      : null;
  const referrals = (
    <View style={{ gap: 12 }}>
      <View style={[styles.row, styles.between]}>
        <Heading>{tr('referrals') + (hasReferrals ? ' (' + detail.referrals.length + ')' : '')}</Heading>
        {counter && hasReferrals ? <Body>{counter}</Body> : null}
      </View>
      {hasReferrals ? detail.referrals.map((r) => <ReferralCard key={r.businessId} r={r} copy={copy} onRemind={p.onRemind} />) : (
        <Card>
          <View style={styles.empty}>
            <MaterialCommunityIcons name="storefront-outline" size={32} color={colors.text.muted} />
            {open ? <Title>{tr('emptyTitle')}</Title> : null}
            <Text style={[styles.body, styles.center, { color: colors.text.secondary }]}>{open ? forWho('emptyBody') : tr('emptyEnded')}</Text>
          </View>
        </Card>
      )}
    </View>
  );

  return (
    <View style={{ gap: 20 }}>
      <Hero copy={copy} now={now} />
      {open && detail.referralCode ? <CodeCard copy={copy} code={detail.referralCode} p={p} /> : null}
      {hasReferrals ? (
        <>
          {referrals}
          {payout}
          {open ? <Card><Collapsible testID="bonus-how" title={tr('howTitle')}><Steps copy={copy} /></Collapsible></Card> : null}
        </>
      ) : (
        <>{how}{payout}{referrals}</>
      )}
      <View style={{ gap: 12 }}>
        <Heading>{tr('faqTitle')}</Heading>
        <Card>
          {faqs.map(([q, a], i) => (
            <View key={q} style={i ? { borderTopWidth: 1, borderTopColor: colors.divider } : null}>
              <Collapsible title={q} initiallyOpen={i === 0}><Body>{a}</Body></Collapsible>
            </View>
          ))}
        </Card>
      </View>
    </View>
  );
}

export const styles = StyleSheet.create({
  card: { borderWidth: 1, padding: 16, gap: 12 },
  heading: { fontFamily: fontFamily.display, fontSize: 18, lineHeight: 24 },
  title: { fontFamily: fontFamily.semibold, fontSize: 15, lineHeight: 21 },
  body: { fontFamily: fontFamily.regular, fontSize: 14, lineHeight: 20 },
  small: { fontFamily: fontFamily.medium, fontSize: 11, lineHeight: 14 },
  center: { textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  between: { justifyContent: 'space-between', flexWrap: 'wrap' },
  grow: { flex: 1 },
  action: { minHeight: 44, paddingHorizontal: 16, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  link: { paddingHorizontal: 4, minHeight: 40 },
  actionText: { fontFamily: fontFamily.semibold, fontSize: 14, lineHeight: 20, flexShrink: 1, textAlign: 'center' },
  iconAction: { width: 44, height: 44, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  hero: { padding: 20, gap: 12 },
  tag: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, paddingVertical: 4, borderRadius: 999 },
  tagText: { fontFamily: fontFamily.semibold, fontSize: 12, lineHeight: 16 },
  amount: { fontFamily: fontFamily.displayBold, fontSize: 36, lineHeight: 44, color: '#FFFFFF', marginBottom: -12 },
  clock: { minWidth: 64, paddingVertical: 8, paddingHorizontal: 8, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center' },
  clockValue: { fontFamily: fontFamily.bold, fontSize: 20, lineHeight: 26, color: '#FFFFFF' },
  clockUnit: { fontFamily: fontFamily.regular, fontSize: 12, lineHeight: 16, color: '#DCE7F8' },
  heroNote: { borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.2)', paddingTop: 12 },
  codeBox: { borderWidth: 1, borderStyle: 'dashed', borderRadius: 12, padding: 8, paddingLeft: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  code: { fontFamily: fontFamily.bold, fontSize: 22, lineHeight: 30, letterSpacing: 2, flexShrink: 1 },
  step: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  dot: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  note: { borderRadius: 12, padding: 12 },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingVertical: 8 },
  avatar: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  track: { flexDirection: 'row' },
  trackStep: { flex: 1, alignItems: 'center', gap: 4, paddingHorizontal: 2 },
  trackDot: { width: 24, height: 24, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  bar: { height: 6, borderRadius: 3, overflow: 'hidden', marginVertical: 4 },
  empty: { alignItems: 'center', gap: 8, paddingVertical: 8 },
});

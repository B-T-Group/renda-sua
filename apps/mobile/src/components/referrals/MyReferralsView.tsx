import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../contexts/ThemeContext';
import { fontFamily } from '../../theme/fonts';
import type { ReferredBusinessFollowUp } from '../../types/referredBusiness';
import {
  bonusInitials,
  bonusLocale,
  bonusReasonKey,
  bonusRejectionLines,
  bonusRejectionText,
  formatBonusAmount,
  formatBonusDate,
  formatBonusShortDate,
  historyPayout,
  otherReferrals,
  type ActiveBonus,
  type BonusHistory,
  type BonusHistoryCampaign,
  type BonusHistoryReferral,
  type BonusLocale,
  type BonusPersona,
  type BonusTerms,
} from '../../utils/referralBonus';
import { Action, Body, Card, Heading, Title, styles as base } from './ReferralBonusView';
import { ReferredBusinessCard } from './ReferredBusinessCard';

type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];
type Vars = Record<string, string | number>;
type Tone = 'good' | 'bad' | 'wait' | 'plain';

export interface MyReferralsViewProps {
  history: BonusHistory;
  list: ReferredBusinessFollowUp[];
  listFailed?: boolean;
  shell: BonusPersona;
  copied: boolean;
  loadingMore?: boolean;
  moreFailed?: boolean;
  onCopy: () => void;
  onShareWhatsapp: () => void;
  onShare: () => void;
  onOpenLive: (campaignId: string) => void;
  onLoadMore: () => void;
  onRetry: () => void;
}

function useCopy() {
  const { t, i18n } = useTranslation();
  const tr = (key: string, vars?: Vars) => String(t('myReferrals.' + key, vars));
  const tb = (key: string, vars?: Vars) => String(t('referralBonus.' + key, vars));
  return { t, tr, tb, locale: bonusLocale(i18n.language) as BonusLocale };
}
type Copy = ReturnType<typeof useCopy>;

function useTone(tone: Tone) {
  const { colors } = useTheme();
  if (tone === 'good') return { bg: colors.successTint, fg: colors.success.dark };
  if (tone === 'bad') return { bg: colors.errorTint, fg: colors.error.dark };
  if (tone === 'wait') return { bg: colors.warningTint, fg: colors.warning.dark };
  return { bg: colors.divider, fg: colors.text.primary };
}

function LiveCard({ live, copy, onOpen }: { live: ActiveBonus; copy: Copy; onOpen: () => void }) {
  const { colors, borderRadius } = useTheme();
  const vars = {
    amount: formatBonusAmount(live.amount, live.currency, copy.locale),
    deadline: formatBonusDate(live.endsAt, live.timezone, copy.locale),
  };
  return (
    <Pressable
      testID="my-referrals-live"
      accessibilityRole="button"
      onPress={onOpen}
      style={({ pressed }) => [base.hero, { backgroundColor: colors.primary.dark, borderRadius: borderRadius.lg, opacity: pressed ? 0.85 : 1 }]}
    >
      <View style={[base.tag, { backgroundColor: colors.accent.main }]}>
        <MaterialCommunityIcons name="gift-outline" size={14} color={colors.accent.ink} />
        <Text style={[base.tagText, { color: colors.accent.ink }]}>{copy.tb('tag')}</Text>
      </View>
      <View style={{ gap: 4 }}>
        <Text style={styles.liveTitle}>{copy.tb('homeTitle', vars)}</Text>
        <Body color="#DCE7F8">{copy.tr('liveUntil', vars)}</Body>
      </View>
      <View style={[base.row, base.heroNote]}>
        <View style={base.grow}><Title color="#FFFFFF">{copy.tr('liveCta')}</Title></View>
        <MaterialCommunityIcons name="chevron-right" size={22} color="#FFFFFF" />
      </View>
    </Pressable>
  );
}

function CodeCard({ code, copy, p }: { code: string | null; copy: Copy; p: MyReferralsViewProps }) {
  const { colors, borderRadius } = useTheme();
  if (!code) {
    return <Card><Title>{copy.tb('yourCode')}</Title><Body>{copy.tr('noCode')}</Body></Card>;
  }
  return (
    <Card>
      <Body>{copy.tb('yourCode')}</Body>
      <View style={[base.codeBox, { borderColor: colors.borderStrong, backgroundColor: colors.pageBackground }]}>
        <Text selectable style={[base.code, { color: colors.text.primary }]}>{code}</Text>
        <Action testID="my-referrals-copy" kind="soft" icon={p.copied ? 'check' : 'content-copy'} label={copy.tb(p.copied ? 'copied' : 'copy')} onPress={p.onCopy} />
      </View>
      <View style={base.row}>
        <Action testID="my-referrals-whatsapp" grow icon="whatsapp" label={copy.tb('shareWhatsapp')} onPress={p.onShareWhatsapp} />
        <Pressable
          testID="my-referrals-share"
          accessibilityRole="button"
          accessibilityLabel={copy.tb('shareMore')}
          onPress={p.onShare}
          style={[base.iconAction, { borderColor: colors.borderStrong, borderRadius: borderRadius.button }]}
        >
          <MaterialCommunityIcons name="share-variant" size={20} color={colors.text.primary} />
        </Pressable>
      </View>
      <Body>{copy.tr('codeHint')}</Body>
    </Card>
  );
}

const OUTCOME_TONE: Record<BonusHistoryReferral['outcome'], Tone> = { approved: 'good', rejected: 'bad', ineligible: 'bad', missed: 'plain' };

function Pill({ label, tone }: { label: string; tone: Tone }) {
  const { bg, fg } = useTone(tone);
  return (
    <View style={[styles.pill, { backgroundColor: bg }]}>
      <Text style={[base.tagText, { color: fg }]}>{label}</Text>
    </View>
  );
}

const PAYOUT: Record<NonNullable<BonusHistoryReferral['payoutStatus']>, { tone: Tone; icon: IconName }> = {
  paid: { tone: 'good', icon: 'cellphone-check' },
  wallet: { tone: 'good', icon: 'wallet-outline' },
  processing: { tone: 'wait', icon: 'clock-outline' },
  failed: { tone: 'bad', icon: 'alert-circle-outline' },
};

function PayoutNote({ r, c, copy, status }: { r: BonusHistoryReferral; c: BonusTerms; copy: Copy; status: NonNullable<BonusHistoryReferral['payoutStatus']> }) {
  const { colors } = useTheme();
  const { bg, fg } = useTone(PAYOUT[status].tone);
  const vars = { amount: formatBonusAmount(r.amount, c.currency, copy.locale), phone: r.payoutPhone ?? '' };
  return (
    <View testID={'my-referrals-payout-' + status} style={[base.note, styles.payout, { backgroundColor: bg }]}>
      <MaterialCommunityIcons name={PAYOUT[status].icon} size={20} color={fg} />
      <View style={base.grow}>
        <Title color={fg}>{copy.tr(status, vars)}</Title>
        <Body color={colors.text.primary}>{copy.tr(status === 'paid' && r.payoutPhone ? 'paidTo' : status + 'Body', vars)}</Body>
      </View>
    </View>
  );
}

function Referral({ r, c, copy }: { r: BonusHistoryReferral; c: BonusTerms; copy: Copy }) {
  const { colors } = useTheme();
  const outcome = OUTCOME_TONE[r.outcome] ? r.outcome : 'missed';
  const payout = historyPayout(r.payoutStatus);
  const itemsLabel = !r.itemsDone && r.approvedItems != null
    ? copy.tb('itemsProgress', { done: r.approvedItems, n: c.minItems })
    : c.minItems === 1 ? copy.tb('pItemsOne') : copy.tb('pItems', { n: c.minItems });
  const steps: [string, boolean][] = [
    [copy.tb('pSigned'), true],
    [copy.tb('pContract'), r.contractSigned],
    [itemsLabel, r.itemsDone],
    [copy.tr('stepApproval'), outcome === 'approved'],
  ];
  return (
    <View testID={'my-referrals-item-' + r.businessId} style={[styles.item, { borderTopColor: colors.divider }]}>
      <View style={base.row}>
        <View style={[base.avatar, { backgroundColor: colors.primaryTint }]}>
          <Text style={[base.title, { color: colors.primary.main }]}>{bonusInitials(r.businessName)}</Text>
        </View>
        <View style={base.grow}>
          <Title>{r.businessName}</Title>
          <Body>{copy.tb('joined', { date: formatBonusShortDate(r.signedUpAt, c.timezone, copy.locale) })}</Body>
        </View>
      </View>
      <Pill label={copy.tr(outcome)} tone={OUTCOME_TONE[outcome]} />
      {outcome !== 'ineligible' ? (
        <View style={{ gap: 4 }}>
          {steps.map(([step, done], i) => (
            <View key={i} accessible accessibilityLabel={copy.tr(done ? 'stepDone' : 'stepMissing', { step })} style={base.row}>
              <MaterialCommunityIcons name={done ? 'check-circle' : 'close-circle-outline'} size={18} color={done ? colors.cta.main : colors.text.muted} />
              <View style={base.grow}><Body color={done ? colors.text.primary : colors.text.secondary}>{step}</Body></View>
            </View>
          ))}
        </View>
      ) : null}
      {outcome === 'rejected' || outcome === 'ineligible' ? (
        <Body color={colors.text.primary}>{bonusRejectionText(bonusRejectionLines(r, (k) => String(copy.t(k)))) || String(copy.t(bonusReasonKey(r.reason)))}</Body>
      ) : null}
      {payout ? <PayoutNote r={r} c={c} copy={copy} status={payout} /> : null}
    </View>
  );
}

function PastCampaign({ h, copy, initiallyOpen }: { h: BonusHistoryCampaign; copy: Copy; initiallyOpen: boolean }) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(initiallyOpen);
  const c = h.campaign;
  const money = (n: number) => formatBonusAmount(n, c.currency, copy.locale);
  const n = h.referrals.length;
  const ended = c.endReason === 'budget_exhausted' ? 'endedBudget' : c.endReason === 'stopped' ? 'endedStopped' : null;
  return (
    <Card testID={'my-referrals-campaign-' + c.id}>
      <Pressable
        testID={'my-referrals-toggle-' + c.id}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        style={base.row}
      >
        <View style={[base.grow, { gap: 4 }]}>
          <Title>{copy.tr('perBusiness', { amount: money(c.amount) })}</Title>
          <Body>{copy.tr('range', { from: formatBonusShortDate(c.startsAt, c.timezone, copy.locale), to: formatBonusDate(c.endsAt, c.timezone, copy.locale) })}</Body>
          <View style={[base.row, { flexWrap: 'wrap' }]}>
            <Pill
              label={h.earnedAmount > 0 ? copy.tb('earnedTotal', { amount: money(h.earnedAmount) }) : copy.tr('noEarnings')}
              tone={h.earnedAmount > 0 ? 'good' : 'plain'}
            />
            <Body>{copy.tr(n === 1 ? 'countOne' : 'count', { n })}</Body>
          </View>
        </View>
        <MaterialCommunityIcons name={open ? 'chevron-up' : 'chevron-down'} size={22} color={colors.text.secondary} />
      </Pressable>
      {open ? (
        <View style={{ gap: 16 }}>
          {ended ? <Body>{copy.tb(ended)}</Body> : null}
          {h.referrals.map((r) => <Referral key={r.businessId} r={r} c={c} copy={copy} />)}
          {h.hasMoreReferrals ? <Body>{copy.tr('moreReferrals')}</Body> : null}
        </View>
      ) : null}
    </Card>
  );
}

export function MyReferralsView(p: MyReferralsViewProps) {
  const { colors } = useTheme();
  const copy = useCopy();
  const { history } = p;
  const others = otherReferrals(p.list, history.campaigns);
  const live = history.live;
  const hasPast = history.campaigns.length > 0;
  return (
    <View style={{ gap: 20 }}>
      {live ? <LiveCard live={live} copy={copy} onOpen={() => p.onOpenLive(live.id)} /> : null}
      <CodeCard code={history.referralCode} copy={copy} p={p} />
      {hasPast ? (
        <View style={{ gap: 12 }}>
          <Heading>{copy.tr('pastTitle')}</Heading>
          {history.campaigns.map((h, i) => <PastCampaign key={h.campaign.id} h={h} copy={copy} initiallyOpen={i === 0} />)}
          {p.moreFailed ? <Body color={colors.error.main}>{copy.tr('loadError')}</Body> : null}
          {history.nextOffset != null ? (
            <View style={{ alignItems: 'center' }}>
              <Action
                testID="my-referrals-more"
                kind="soft"
                label={p.loadingMore ? String(copy.t('common.loading', 'Loading...')) : copy.tr('loadMore')}
                onPress={p.onLoadMore}
              />
            </View>
          ) : null}
        </View>
      ) : null}
      {p.listFailed ? (
        <Card>
          <Body color={colors.error.main}>{String(copy.t('referrals.followUp.loadError'))}</Body>
          <Action kind="soft" label={copy.tb('retry')} onPress={p.onRetry} />
        </Card>
      ) : others.length ? (
        <View style={{ gap: 12 }}>
          <Heading>{copy.tr(hasPast ? 'otherTitle' : 'listTitle') + ' (' + others.length + ')'}</Heading>
          {others.map((b) => <ReferredBusinessCard key={b.businessId} business={b} showCommission={p.shell === 'agent'} />)}
        </View>
      ) : !hasPast ? (
        <Card testID="my-referrals-empty">
          <View style={base.empty}>
            <MaterialCommunityIcons name="storefront-outline" size={32} color={colors.text.muted} />
            <Title>{copy.tb('emptyTitle')}</Title>
            <Text style={[base.body, base.center, { color: colors.text.secondary }]}>{copy.tr('emptyBody')}</Text>
          </View>
        </Card>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  liveTitle: { fontFamily: fontFamily.display, fontSize: 22, lineHeight: 28, color: '#FFFFFF' },
  pill: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  payout: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  item: { borderTopWidth: 1, paddingTop: 16, gap: 10 },
});

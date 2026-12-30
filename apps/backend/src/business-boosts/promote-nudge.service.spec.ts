import {
  PromoteNudgeService,
  localHour,
  promoteNudgeCapAllows,
  promoteNudgeIdempotencyKey,
  type PromoteNudgeCandidate,
} from './promote-nudge.service';
import { buildPromoteNudgeMessage } from './promote-nudge.messages';
import { PaymentRoutingService } from '../stripe-payments/payment-routing.service';

const NOW = new Date('2026-12-30T09:05:00Z'); // 10:05 in Africa/Douala
const DAY = 24 * 60 * 60 * 1000;
const B1 = '11111111-1111-4111-8111-111111111111';

function candidate(over: Partial<PromoteNudgeCandidate> = {}): PromoteNudgeCandidate {
  return {
    business_id: B1,
    user_id: 'user-1',
    preferred_language: 'fr',
    user_timezone: 'Africa/Douala',
    owner_country: 'CM',
    location_country: null,
    tips_reminders_enabled: true,
    lifecycle_status: 'active',
    account_status: 'active',
    user_deleted_at: null,
    active_item_count: 6,
    last_sale_at: null,
    has_live_boost: false,
    push_enabled: true,
    has_push_token: true,
    ...over,
  };
}

function setup(pages: PromoteNudgeCandidate[][], ledger: Array<{ business_id: string; sent_at: string }> = [], claimOk = true) {
  const calls: Array<{ q: string; v: any }> = [];
  const hasura = {
    executeQuery: jest.fn(async (q: string, v: any) => {
      calls.push({ q, v });
      if (q.includes('PromoteNudgePaymentSystems')) {
        return { supported_payment_systems: [{ name: 'mobile_money', country: 'CM' }, { name: 'stripe', country: 'CA' }] };
      }
      if (q.includes('PromoteNudgeCandidates')) {
        const idx = v.after === '00000000-0000-0000-0000-000000000000' ? 0 : pages.findIndex((p) => p[p.length - 1].business_id === v.after) + 1;
        return { boost_promote_nudge_candidates: pages[idx] ?? [] };
      }
      if (q.includes('PromoteNudgeLedger')) return { boost_promote_nudge_sends: ledger };
      return {};
    }),
    executeMutation: jest.fn(async (q: string, v: any) => {
      calls.push({ q, v });
      if (q.includes('ClaimPromoteNudge')) return { claim_boost_promote_nudge: claimOk ? [{ id: 'ledger-1' }] : [] };
      if (q.includes('InsertPromoteNudgeNotice')) return { insert_user_messages_one: { id: 'msg-1' } };
      return {};
    }),
  };
  const notifications = { sendBoostMerchantPush: jest.fn(async () => undefined) };
  const deepLinks = { custom: jest.fn(() => ({ app: 'rendasua://business/boosts/new', universal: 'x', path: '/business/boosts/new' })) };
  const routing = {
    countrySupportsBoostPayments: (code: string | null) => code === 'CM' || code === 'GA' || code === 'CA',
  } as unknown as PaymentRoutingService;
  const config = { get: jest.fn(() => ({ enabled: true })) };
  const posthog = { capture: jest.fn() };
  const svc = new PromoteNudgeService(
    hasura as any,
    notifications as any,
    deepLinks as any,
    routing,
    config as any,
    posthog as any
  );
  return { svc, hasura, notifications, posthog, calls };
}

describe('PromoteNudgeService eligibility gating', () => {
  it('nudges an eligible business with no sales at its local 10:00', async () => {
    const { svc, notifications, hasura } = setup([[candidate()]]);
    const r = await svc.run({ now: NOW });
    expect(r.sent).toBe(1);
    expect(notifications.sendBoostMerchantPush).toHaveBeenCalledTimes(1);
    const notice = hasura.executeMutation.mock.calls.find(([q]) => q.includes('InsertPromoteNudgeNotice'))![1];
    expect(notice.object.notice_idempotency_key).toBe('boost.promote_nudge:' + B1 + ':2026-12-30');
    expect(notice.object.message_payload).toMatchObject({
      type: 'boost_promote_nudge',
      screen: 'BusinessBoostCreate',
      path: '/business/boosts/new',
    });
    expect(notice.object.message).toContain('Faites connaître votre boutique');
  });

  it.each([
    ['fewer than 5 items', { active_item_count: 4 }, 'not_suggested'],
    ['unsupported payment country', { owner_country: 'TG' }, 'not_suggested'],
    ['recent sale', { last_sale_at: new Date(NOW.getTime() - 3 * DAY).toISOString() }, 'not_suggested'],
    ['tips opt-out', { tips_reminders_enabled: false }, 'tips_opt_out'],
    ['live or in-review boost', { has_live_boost: true }, 'live_boost'],
    ['suspended business', { lifecycle_status: 'suspended' }, 'business_suspended'],
    ['deleted owner', { account_status: 'deleted' }, 'account_inactive'],
    ['not local 10:00', { user_timezone: 'America/Toronto' }, 'not_local_send_hour'],
  ])('skips %s', async (_label, over, reason) => {
    const { svc, notifications, hasura } = setup([[candidate(over as Partial<PromoteNudgeCandidate>)]]);
    const r = await svc.run({ now: NOW });
    expect(r.sent).toBe(0);
    expect(r.skipped[reason as string]).toBe(1);
    expect(notifications.sendBoostMerchantPush).not.toHaveBeenCalled();
    expect(hasura.executeMutation).not.toHaveBeenCalled();
  });

  it('treats a sale exactly 15 days ago as recent, and older as not', async () => {
    const exact = setup([[candidate({ last_sale_at: new Date(NOW.getTime() - 15 * DAY).toISOString() })]]);
    expect((await exact.svc.run({ now: NOW })).sent).toBe(0);
    const older = setup([[candidate({ last_sale_at: new Date(NOW.getTime() - 15 * DAY - 1000).toISOString() })]]);
    expect((await older.svc.run({ now: NOW })).sent).toBe(1);
  });

  it('writes the in-app notice but sends no push without a push token or with push disabled', async () => {
    const noToken = setup([[candidate({ has_push_token: false })]]);
    const r1 = await noToken.svc.run({ now: NOW });
    expect(r1.sent).toBe(1);
    expect(r1.inAppOnly).toBe(1);
    expect(noToken.notifications.sendBoostMerchantPush).not.toHaveBeenCalled();
    const pushOff = setup([[candidate({ push_enabled: false })]]);
    await pushOff.svc.run({ now: NOW });
    expect(pushOff.notifications.sendBoostMerchantPush).not.toHaveBeenCalled();
  });

  it('does not send when the database claim refuses (cap or rerun)', async () => {
    const { svc, notifications, hasura } = setup([[candidate()]], [], false);
    const r = await svc.run({ now: NOW });
    expect(r.sent).toBe(0);
    expect(r.skipped.cap_reached).toBe(1);
    expect(hasura.executeMutation.mock.calls.some(([q]) => q.includes('InsertPromoteNudgeNotice'))).toBe(false);
    expect(notifications.sendBoostMerchantPush).not.toHaveBeenCalled();
  });

  it('dry run counts by country and writes nothing', async () => {
    const { svc, hasura } = setup([[candidate(), candidate({ business_id: '22222222-2222-4222-8222-222222222222', owner_country: 'GA', user_timezone: 'Africa/Libreville' })]]);
    const r = await svc.run({ now: NOW, dryRun: true, ignoreLocalHour: true });
    expect(r.wouldSendByCountry).toEqual({ CM: 1, GA: 1 });
    expect(hasura.executeMutation).not.toHaveBeenCalled();
  });

  it('logs an analytics event for each send', async () => {
    const { svc, posthog } = setup([[candidate()]]);
    await svc.run({ now: NOW });
    expect(posthog.capture).toHaveBeenCalledWith(expect.objectContaining({ event: 'boost_promote_nudge_sent' }));
  });
});

describe('promote nudge caps', () => {
  const ago = (days: number) => new Date(NOW.getTime() - days * DAY);
  it('blocks a third send within 12 months', () => {
    expect(promoteNudgeCapAllows([ago(300), ago(120)], NOW)).toBe(false);
  });
  it('allows again once the older sends leave the 365-day window', () => {
    expect(promoteNudgeCapAllows([ago(400), ago(100)], NOW)).toBe(true);
  });
  it('blocks a send within 90 days of the last one', () => {
    expect(promoteNudgeCapAllows([ago(89)], NOW)).toBe(false);
  });
  it('allows a send after 90 days', () => {
    expect(promoteNudgeCapAllows([ago(91)], NOW)).toBe(true);
  });
  it('never sends twice on the same UTC day', () => {
    expect(promoteNudgeCapAllows([new Date('2026-12-30T01:00:00Z')], NOW)).toBe(false);
  });
  it('pre-filters capped businesses from the ledger before claiming', async () => {
    const { svc, hasura } = setup([[candidate()]], [
      { business_id: B1, sent_at: ago(200).toISOString() },
      { business_id: B1, sent_at: ago(100).toISOString() },
    ]);
    const r = await svc.run({ now: NOW });
    expect(r.skipped.cap_reached).toBe(1);
    expect(hasura.executeMutation).not.toHaveBeenCalled();
  });
  it('uses a per-business per-UTC-day idempotency key', () => {
    expect(promoteNudgeIdempotencyKey(B1, NOW)).toBe('boost.promote_nudge:' + B1 + ':2026-12-30');
  });
});

describe('local hour', () => {
  it('maps UTC to the owner time zone and tolerates bad zones', () => {
    expect(localHour(NOW, 'Africa/Douala')).toBe(10);
    expect(localHour(NOW, 'America/Toronto')).toBe(4);
    expect(localHour(new Date('2026-12-30T15:05:00Z'), 'America/Toronto')).toBe(10);
    expect(localHour(NOW, 'Not/AZone')).toBe(9);
  });
});

describe('promote nudge copy', () => {
  it('is inviting in English and French, without sales or days', () => {
    const en = buildPromoteNudgeMessage('en');
    expect(en.title).toBe('Get your store seen');
    expect(en.body).toBe('Have you thought about promoting your business? More people will see your products and get to know you.');
    const fr = buildPromoteNudgeMessage('fr-CM');
    expect(fr.title).toBe('Faites connaître votre boutique');
    expect(fr.body).toBe('Avez-vous pensé à promouvoir votre entreprise\u00a0? Plus de personnes verront vos produits et vous connaîtront.');
    for (const m of [en, fr]) {
      expect((m.title + m.body).toLowerCase()).not.toMatch(/sale|vente|day|jour|\d/);
      expect(m.body).not.toMatch(/ \?/);
    }
  });
  it('defaults to English', () => {
    expect(buildPromoteNudgeMessage(null).locale).toBe('en');
  });
});

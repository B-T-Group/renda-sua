import { BadRequestException, ConflictException } from '@nestjs/common';
import { DEFAULT_PUSH_COPY, type CampaignRow, type ReferralFacts } from './referral-bounty.policy';
import { ReferralBountyService } from './referral-bounty.service';

const campaign = (patch: Partial<CampaignRow> = {}): CampaignRow =>
  ({
    id: 'camp-1',
    name: 'Launch',
    country_code: 'CM',
    timezone: 'Africa/Douala',
    personas: ['agent', 'business'],
    currency: 'XAF',
    bounty_amount: '5000',
    budget_amount: '50000',
    committed_amount: '0',
    min_items: 5,
    max_bounties_per_referrer: 5,
    whatsapp_enabled: false,
    starts_at: '2020-01-01T00:00:00Z',
    ends_at: '2099-01-01T00:00:00Z',
    status: 'launched',
    end_reason: null,
    ...DEFAULT_PUSH_COPY,
    launched_at: '2020-01-01T00:00:00Z',
    announced_at: null,
    ended_at: null,
    created_at: '2020-01-01T00:00:00Z',
    ...patch,
  }) as CampaignRow;

const facts = (patch: Partial<ReferralFacts> = {}): ReferralFacts => ({
  business_id: 'biz-1',
  business_name: 'Shop',
  owner_user_id: 'owner-1',
  created_at: '2026-06-01T00:00:00Z',
  referral_applied_at: null,
  referrer_persona: 'agent',
  agent_id: 'agent-1',
  referrer_business_id: null,
  referrer_user_id: 'referrer-1',
  owner_phone: null,
  owner_active: true,
  referrer_active: true,
  country_code: 'CM',
  referrer_country_code: 'CM',
  lifecycle_status: 'active',
  contract_signed: true,
  approved_items: 5,
  review_status: null,
  review_reason: null,
  owner_phones: ['11111111'],
  referrer_phones: ['22222222'],
  linked_accounts: false,
  duplicate_identity: false,
  ...patch,
});

function setup(opts: {
  campaign?: CampaignRow | null;
  facts?: ReferralFacts | null;
  paid?: boolean;
  reserveOutcome?: string;
} = {}) {
  const inserts: unknown[][] = [];
  const q = jest.fn(async (sql: string, params: unknown[] = []) => {
    if (sql.includes('FOR UPDATE')) return opts.campaign === null ? [] : [opts.campaign ?? campaign()];
    if (sql.includes('duplicate_identity')) return opts.facts === null ? [] : [opts.facts ?? facts()];
    if (sql.includes('SELECT 1 FROM public.referral_bounties WHERE business_id')) {
      return opts.paid ? [{ '?column?': 1 }] : [];
    }
    if (sql.includes('preferred_language')) return [{ preferred_language: 'fr' }];
    if (sql.includes('INSERT INTO public.referral_bounty_reviews')) {
      inserts.push(params);
      return [];
    }
    return [];
  });
  const db = { transaction: async (fn: (query: typeof q) => Promise<unknown>) => fn(q), query: jest.fn() };
  const engine = {
    reserve: jest.fn(async () => 'reserved'),
    reserveWithQuery: jest.fn(async (..._args: unknown[]) => opts.reserveOutcome ?? 'reserved'),
    settleBusiness: jest.fn(async () => undefined),
  };
  const notifier = { notifyRejected: jest.fn(async () => undefined) };
  const service = new ReferralBountyService(db as any, engine as any, notifier as any, {} as any);
  return { service, engine, notifier, inserts, q };
}

describe('ReferralBountyService.review', () => {
  it('rejects a blank rejection before touching the campaign', async () => {
    const { service, q } = setup();
    await expect(service.review('camp-1', 'biz-1', false, '  ', 'admin-1', [])).rejects.toBeInstanceOf(
      BadRequestException
    );
    expect(q).not.toHaveBeenCalled();
  });

  it('blocks the referrer or owner from reviewing their own referral', async () => {
    const { service, engine } = setup();
    await expect(service.review('camp-1', 'biz-1', true, undefined, 'referrer-1')).rejects.toThrow(
      'own referral'
    );
    await expect(service.review('camp-1', 'biz-1', true, undefined, 'owner-1')).rejects.toThrow(
      'own referral'
    );
    expect(engine.reserveWithQuery).not.toHaveBeenCalled();
  });

  it('refuses a second payout after the business already earned a bonus', async () => {
    const { service, engine, inserts } = setup({ paid: true });
    await expect(service.review('camp-1', 'biz-1', true, undefined, 'admin-1')).rejects.toBeInstanceOf(
      ConflictException
    );
    expect(inserts).toHaveLength(0);
    expect(engine.reserveWithQuery).not.toHaveBeenCalled();
  });

  it('refuses approval after the campaign has stopped', async () => {
    const { service, engine } = setup({ campaign: campaign({ status: 'ended', end_reason: 'stopped' }) });
    await expect(service.review('camp-1', 'biz-1', true, undefined, 'admin-1')).rejects.toThrow(
      'not running'
    );
    expect(engine.reserveWithQuery).not.toHaveBeenCalled();
  });

  it('does not pay a duplicate-identity referral even if an admin approves it', async () => {
    const { service, engine, inserts } = setup({ facts: facts({ duplicate_identity: true }) });
    await expect(service.review('camp-1', 'biz-1', true, undefined, 'admin-1')).rejects.toThrow(
      'duplicate_identity'
    );
    expect(inserts).toHaveLength(0);
    expect(engine.reserveWithQuery).not.toHaveBeenCalled();
  });

  it('does not pay a business that is still waiting on activation', async () => {
    const { service, engine } = setup({
      facts: facts({ lifecycle_status: 'contract_signed', contract_signed: true }),
    });
    await expect(service.review('camp-1', 'biz-1', true, undefined, 'admin-1')).rejects.toThrow(
      'has not completed every step'
    );
    expect(engine.reserveWithQuery).not.toHaveBeenCalled();
  });

  it('records approval and reserves the bonus for a qualified referral', async () => {
    const { service, engine, inserts } = setup();
    await expect(service.review('camp-1', 'biz-1', true, undefined, 'admin-1')).resolves.toEqual({
      outcome: 'reserved',
    });
    expect(inserts[0]?.[2]).toBe('approved');
    expect(engine.reserveWithQuery).toHaveBeenCalledWith(expect.any(Function), 'camp-1', 'biz-1');
    expect(engine.reserve).not.toHaveBeenCalled();
    expect(engine.settleBusiness).toHaveBeenCalledWith('biz-1');
  });

  it('takes the reserve lock first and drops the approval when the bonus cannot be reserved', async () => {
    const { service, engine, q } = setup({ reserveOutcome: 'budget_exhausted' });
    await expect(service.review('camp-1', 'biz-1', true, undefined, 'admin-1')).resolves.toEqual({
      outcome: 'budget_exhausted',
    });
    const sqls = q.mock.calls.map((c) => String(c[0]));
    expect(sqls[0]).toContain('pg_advisory_xact_lock');
    expect(sqls.some((sql) => sql.includes('DELETE FROM public.referral_bounty_reviews'))).toBe(true);
    expect(engine.settleBusiness).not.toHaveBeenCalled();
  });

  it('accepts a codes-only rejection and notifies the referrer', async () => {
    const { service, notifier, inserts } = setup();
    await expect(
      service.review('camp-1', 'biz-1', false, undefined, 'admin-1', ['images_blurry'])
    ).resolves.toEqual({ outcome: 'rejected' });
    expect(inserts[0]?.[2]).toBe('rejected');
    expect(inserts[0]?.[5]).toEqual(['images_blurry']);
    expect(String(inserts[0]?.[3] ?? '')).not.toHaveLength(0);
    await Promise.resolve();
    expect(notifier.notifyRejected).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'referrer-1', businessId: 'biz-1', codes: ['images_blurry'] })
    );
  });
});

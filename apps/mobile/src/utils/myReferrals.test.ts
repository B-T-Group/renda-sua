import { describe, expect, it, vi } from 'vitest';
import en from '../i18n/locales/en.json';
import fr from '../i18n/locales/fr.json';
import { appendHistory, historyPayout, otherReferrals, type BonusHistory, type BonusHistoryCampaign } from './referralBonus';

const get = vi.fn();
vi.mock('../services/apiClient', () => ({ api: { get: (...a: unknown[]) => get(...a) } }));
import { loadBonusHistory } from '../services/referralBonusApi';

const camp = (id: string, ...ids: string[]) =>
  ({ campaign: { id }, referrals: ids.map((businessId) => ({ businessId })) }) as unknown as BonusHistoryCampaign;

describe('my referrals', () => {
  it('appends pages without duplicates and keeps the header', () => {
    const a = { referralCode: 'A', persona: 'agent', live: { id: 'l' }, campaigns: [camp('1')], nextOffset: 1 } as unknown as BonusHistory;
    const b = { ...a, live: null, campaigns: [camp('1'), camp('2')], nextOffset: null };
    const out = appendHistory(a, b);
    expect(out.campaigns.map((c) => c.campaign.id)).toEqual(['1', '2']);
    expect(out.live).toEqual({ id: 'l' });
    expect(out.nextOffset).toBeNull();
  });
  it('hides referrals already listed under an offer', () => {
    expect(otherReferrals([{ businessId: 'x' }, { businessId: 'y' }], [camp('1', 'x')])).toEqual([{ businessId: 'y' }]);
  });
  it('treats unknown payout states as processing', () => {
    expect(historyPayout(null)).toBeNull();
    expect(historyPayout('failed')).toBe('failed');
    expect(historyPayout('new')).toBe('processing');
  });
  it('requests a page', async () => {
    await loadBonusHistory(5);
    expect(get).toHaveBeenCalledWith('/referral-bounties/history?offset=5');
  });
  it('has matching, commission-free copy with French typography', () => {
    expect(Object.keys(fr.myReferrals).sort()).toEqual(Object.keys(en.myReferrals).sort());
    expect(fr.myReferrals.title).toBe('Mes parrainages');
    for (const v of [...Object.values(en.myReferrals), ...Object.values(fr.myReferrals)]) expect(v).not.toMatch(/10\s?%|commission|agent/i);
    for (const v of Object.values(fr.myReferrals)) expect(v).not.toMatch(/'| [:?!]|[^\u00a0][:?!]/);
  });
});

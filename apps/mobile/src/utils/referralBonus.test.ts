import { describe, expect, it, vi } from 'vitest';
import en from '../i18n/locales/en.json';
import fr from '../i18n/locales/fr.json';
import { resolveDeepLinkTarget, targetPersonaForDeepLinkPath } from './appDeepLink';
import { bonusCountdown, bonusReasonKey, bonusStepIndex, bonusWhatsappUrl, effectiveState, formatBonusAmount, formatBonusDate, formatBonusTime, referralBonusUrl, type BonusReferral, type BonusTerms } from './referralBonus';

const get = vi.fn();
vi.mock('../services/apiClient', () => ({ api: { get: (...a: unknown[]) => get(...a) } }));
import { clearActiveBonusCache, loadActiveBonus } from '../services/referralBonusApi';

const ID = '11111111-2222-4333-8444-555555555555';

describe('referral bonus links', () => {
  it('opens the steps screen in the right shell', () => {
    expect(targetPersonaForDeepLinkPath('referral-bonus/' + ID)).toBe('agent');
    expect(targetPersonaForDeepLinkPath('business-referral-bonus/' + ID)).toBe('business');
    expect(resolveDeepLinkTarget('business-referral-bonus/' + ID)).toEqual({ type: 'referralBonus', id: ID });
    expect(referralBonusUrl('referral-bonus/' + ID)).toBe('rendasua://referral-bonus/' + ID);
  });
  it('ignores anything else', () => {
    expect(referralBonusUrl('orders/' + ID)).toBeNull();
    expect(referralBonusUrl(undefined)).toBeNull();
    expect(resolveDeepLinkTarget('referral-bonus')).toEqual({ type: 'dashboard' });
  });
});

describe('referral bonus helpers', () => {
  it('formats like the push copy', () => {
    expect(formatBonusAmount(5000, 'XAF', 'en')).toBe('5,000\u00a0FCFA');
    expect(formatBonusAmount(5000, 'XAF', 'fr')).toBe('5\u00a0000\u00a0FCFA');
    expect(formatBonusDate('2027-01-31T22:59:00Z', 'Africa/Douala', 'en')).toBe('31 January 2027');
    expect(formatBonusTime('2027-01-31T22:59:00Z', 'Africa/Douala', 'en')).toBe('23:59');
  });
  it('counts down and expires locally', () => {
    expect(bonusCountdown('2027-01-02T01:30:00Z', Date.parse('2027-01-01T00:00:00Z'))).toEqual({ days: 1, hours: 1, minutes: 30 });
    const c = { state: 'live', endReason: null, endsAt: '2027-01-01T00:00:00Z' } as BonusTerms;
    expect(effectiveState(c, Date.parse('2027-01-02T00:00:00Z'))).toEqual({ state: 'ended', endReason: 'expired' });
  });
  it('maps progress and reminders', () => {
    expect(bonusStepIndex({ stage: 'contract' } as BonusReferral)).toBe(1);
    expect(bonusStepIndex({ stage: 'items' } as BonusReferral)).toBe(2);
    expect(bonusStepIndex({ stage: 'qualified', payoutStatus: 'wallet' } as BonusReferral)).toBe(4);
    expect(bonusWhatsappUrl('a b', '+237 670 000 000')).toBe('https://wa.me/237670000000?text=a%20b');
    expect(bonusReasonKey('nope')).toBe('referralBonus.r_rejected');
  });
  it('does not ask for an ID document', () => {
    expect(Object.values(en.referralBonus).join(' ')).not.toMatch(/\bID\b|identity/);
    expect(Object.values(fr.referralBonus).join(' ')).not.toMatch(/identité/i);
  });
  it('never mentions the agent commission in business copy', () => {
    for (const copy of [en.referralBonus, fr.referralBonus] as Record<string, string>[]) {
      for (const [k, v] of Object.entries(copy)) if (k.endsWith('Biz')) expect(v).not.toMatch(/10\s?%/);
    }
  });
});

describe('active bonus cache', () => {
  it('shares one request per user and retries after a failure', async () => {
    clearActiveBonusCache();
    get.mockResolvedValueOnce({ campaign: { id: ID } });
    await Promise.all([loadActiveBonus('u1', 0), loadActiveBonus('u1', 10)]);
    expect(get).toHaveBeenCalledTimes(1);
    get.mockRejectedValueOnce(new Error('down'));
    expect(await loadActiveBonus('u2', 20)).toBeNull();
    get.mockResolvedValueOnce({ campaign: null });
    expect(await loadActiveBonus('u2', 30)).toBeNull();
    expect(get).toHaveBeenCalledTimes(3);
  });
});

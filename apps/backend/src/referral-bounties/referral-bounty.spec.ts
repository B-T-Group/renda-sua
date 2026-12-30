import 'reflect-metadata';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { AdminAuthGuard } from '../admin/admin-auth.guard';
import { AuthGuard } from '../auth/auth.guard';
import { WhatsAppTemplateService } from '../notifications/orchestration/whatsapp-template.service';
import { PERMISSIONS_KEY } from '../rbac/permissions.decorator';
import { PlatformPermissions } from '../rbac/platform-permissions';
import { ReferralBountyAdminController, ReferralBountyController } from './referral-bounty.controller';
import {
  REJECTION_CODES, normalizeRejectionCodes, rejectedCopy, rejectionOf, rejectionText,
  DEFAULT_PUSH_COPY, WHATSAPP_TEMPLATE_KEYS, evaluateReferral, historyOutcome, historyPage, historyPayoutStatus, formatBountyAmount, formatBountyDeadline,
  renderPushCopy, unknownPlaceholders, validateCampaignInput, whatsappParam, whatsappVariables,
  type CampaignRow, type ReferralFacts,
} from './referral-bounty.policy';

const c = {
  id: '550e8400-e29b-41d4-a716-446655440000', country_code: 'CM', timezone: 'Africa/Douala', personas: ['agent', 'business'],
  currency: 'XAF', bounty_amount: '5000.00', min_items: 5, 
  starts_at: '2027-01-04T08:00:00Z', ends_at: '2027-01-31T22:59:00Z', status: 'launched',
  push_title_en: DEFAULT_PUSH_COPY.pushTitleEn, push_body_en: DEFAULT_PUSH_COPY.pushBodyEn,
  push_title_fr: DEFAULT_PUSH_COPY.pushTitleFr, push_body_fr: DEFAULT_PUSH_COPY.pushBodyFr,
  business_push_title_en: DEFAULT_PUSH_COPY.businessPushTitleEn, business_push_body_en: DEFAULT_PUSH_COPY.businessPushBodyEn,
  business_push_title_fr: DEFAULT_PUSH_COPY.businessPushTitleFr, business_push_body_fr: DEFAULT_PUSH_COPY.businessPushBodyFr,
} as CampaignRow;

const f: ReferralFacts = {
  business_id: 'b', business_name: 'Shop', owner_user_id: 'o', created_at: '2027-01-10T00:00:00Z', referral_applied_at: null,
  referrer_persona: 'agent', agent_id: 'a', referrer_business_id: null, referrer_user_id: 'r', owner_phone: null,
  owner_active: true, referrer_active: true, country_code: 'CM', referrer_country_code: 'CM', lifecycle_status: 'active',
  contract_signed: true, approved_items: 5, review_status: 'approved',
  review_reason: null, owner_phones: ['11111111'], referrer_phones: ['22222222'], linked_accounts: false, duplicate_identity: false,
};

describe('referral bounty policy', () => {
  it.each<[Partial<ReferralFacts>, string, string | null]>([
    [{}, 'qualified', null],
    [{ contract_signed: false, lifecycle_status: 'created' }, 'contract', null],
    [{ approved_items: 4 }, 'items', null],
    [{ review_status: null }, 'review', null],
    [{ review_status: 'pending' }, 'review', null],
    [{ lifecycle_status: 'contract_signed' }, 'review', null],
    [{ created_at: '2027-01-01T00:00:00Z' }, 'ineligible', 'outside_window'],
    [{ referral_applied_at: '2027-02-01T00:00:00Z' }, 'ineligible', 'outside_window'],
    [{ owner_user_id: 'r' }, 'ineligible', 'self_referral'],
    [{ owner_phones: ['22222222'] }, 'ineligible', 'self_referral'],
    [{ linked_accounts: true }, 'ineligible', 'self_referral'],
    [{ country_code: 'GA' }, 'ineligible', 'wrong_market'],
    [{ lifecycle_status: 'suspended' }, 'ineligible', 'suspended'],
    [{ review_status: 'rejected' }, 'ineligible', 'rejected'],
    [{ duplicate_identity: true }, 'ineligible', 'duplicate_identity'],
  ])('evaluates %j', (patch, stage, reason) => {
    expect(evaluateReferral(c, { ...f, ...patch })).toMatchObject({ stage, reason });
  });

  it('ignores ID status and honours persona targeting', () => {
    const noId = { ...f, is_verified: false, id_uploaded: false, id_approved: false };
    expect(evaluateReferral(c, noId).stage).toBe('qualified');
    expect(evaluateReferral({ ...c, personas: ['business'] }, f).reason).toBe('persona_not_targeted');
  });

  it('formats copy', () => {
    expect(formatBountyAmount(5000, 'XAF', 'en')).toBe('5,000\u00a0FCFA');
    expect(formatBountyAmount(5000, 'XAF', 'fr')).toBe('5\u00a0000\u00a0FCFA');
    expect(formatBountyDeadline(c.ends_at, c.timezone, 'fr')).toBe('31 janvier 2027');
    expect(renderPushCopy(c, 'en', 'business').body).toContain('another business owner');
    expect(whatsappParam(' A\nB ', 'x')).toBe('A B');
    expect(unknownPlaceholders('{{amount}} {{nope}}')).toEqual(['nope']);
    for (const t of Object.values(DEFAULT_PUSH_COPY)) expect(unknownPlaceholders(t)).toEqual([]);
  });

  it('validates input', () => {
    const i: any = { name: 'n', countryCode: 'CM', personas: ['agent'], bountyAmount: 100, budgetAmount: 100, startsAt: c.starts_at, endsAt: c.ends_at, ...DEFAULT_PUSH_COPY };
    const now = new Date('2027-01-01');
    expect(validateCampaignInput(i, now)).toBeNull();
    expect(validateCampaignInput({ ...i, personas: ['client'] }, now)).toBeTruthy();
    expect(validateCampaignInput({ ...i, budgetAmount: 50 }, now)).toBeTruthy();
    expect(validateCampaignInput({ ...i, bountyAmount: 10.5 }, now)).toBeTruthy();
  });

  it.each(['agent', 'business'] as const)('builds the %s WhatsApp template', (p) => {
    const t = new WhatsAppTemplateService();
    const key = WHATSAPP_TEMPLATE_KEYS[p];
    const variables = whatsappVariables(c, 'fr', null, 'K7M4QX');
    expect(t.category(key)).toBe('MARKETING');
    expect(t.requiredBodyVariables(key)).toEqual(Object.keys(variables));
    const parts: any[] = t.buildComponents({ templateKey: key, variables, ctaUrl: `https://rendasua.com/app/x/${c.id}` });
    expect(parts[1].parameters[0].text).toBe(c.id);
  });

  it('guards admin and user routes', () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, ReferralBountyAdminController)).toContain(AdminAuthGuard);
    expect(Reflect.getMetadata(PERMISSIONS_KEY, ReferralBountyAdminController)).toEqual([PlatformPermissions.PAYMENT_PROGRAMS]);
    expect(Reflect.getMetadata(GUARDS_METADATA, ReferralBountyController)).toContain(AuthGuard);
  });
});

describe('referral history', () => {
  it('maps payout states', () => {
    expect(historyPayoutStatus('paid', null)).toBe('paid');
    expect(historyPayoutStatus('wallet', 'no_verified_phone')).toBe('wallet');
    expect(historyPayoutStatus('wallet', 'withdrawal_pin_required')).toBe('wallet');
    expect(historyPayoutStatus('wallet', 'payout_failed')).toBe('failed');
    expect(historyPayoutStatus('wallet', 'payout_not_started')).toBe('failed');
    for (const s of ['reserved', 'credited', 'paying_out', 'payout_pending'] as const) {
      expect(historyPayoutStatus(s, 'funding_failed')).toBe('processing');
    }
  });
  it('maps outcomes', () => {
    expect(historyOutcome(true, null, null)).toBe('approved');
    expect(historyOutcome(false, 'rejected', 'suspended')).toBe('rejected');
    expect(historyOutcome(false, null, 'referrer_cap')).toBe('ineligible');
    expect(historyOutcome(false, 'approved', null)).toBe('missed');
  });
  it('clamps paging', () => {
    expect(historyPage()).toEqual({ limit: 5, offset: 0 });
    expect(historyPage('999', '3')).toEqual({ limit: 10, offset: 3 });
    expect(historyPage('0', '-4')).toEqual({ limit: 1, offset: 0 });
    expect(historyPage(['1'], 'x')).toEqual({ limit: 5, offset: 0 });
  });
  it('declares history before the :id route', () => {
    const names = Object.getOwnPropertyNames(ReferralBountyController.prototype);
    expect(names.indexOf('history')).toBeLessThan(names.indexOf('get'));
  });
});

describe('rejection reasons', () => {
  it('keeps known codes once, in order', () => {
    expect(normalizeRejectionCodes(['prices_off', 'nope', 'images_blurry', 'prices_off'])).toEqual(['images_blurry', 'prices_off']);
    expect(REJECTION_CODES).toHaveLength(6);
  });
  it('writes readable copy in both languages', () => {
    expect(rejectionText(['images_blurry'], ' Try again ', 'en')).toBe('Images blurry; Try again');
    expect(rejectedCopy('Kora', ['images_blurry'], null, 'en').body).toBe('Your referral of Kora wasn’t approved. Reason: Images blurry');
    const fr = rejectedCopy('Kora', ['images_blurry', 'prices_off'], null, 'fr').body;
    expect(fr).toBe('Votre parrainage de Kora n’a pas été validé. Motif\u00a0: Images floues\u00a0; Les prix semblent incorrects');
  });
  it('reads older free-text rejections as a note', () => {
    expect(rejectionOf({ review_status: 'rejected', review_reason: 'Old' })).toEqual({ rejectionCodes: [], rejectionNote: 'Old' });
    expect(rejectionOf({ review_status: 'rejected', review_reason: 'Images blurry', review_codes: ['images_blurry'] }))
      .toEqual({ rejectionCodes: ['images_blurry'], rejectionNote: null });
    expect(rejectionOf({ review_status: 'approved', review_reason: null })).toEqual({ rejectionCodes: [], rejectionNote: null });
  });
});

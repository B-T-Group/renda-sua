jest.mock('../../stores/RootStore', () => ({ useStore: () => ({ auth: { isAuthenticated: false, user: null } }) }));
jest.mock('../../services/referralBonusApi', () => ({ loadActiveBonus: jest.fn(), loadBonusDetail: jest.fn() }));
jest.mock('../../utils/referralAnalytics', () => ({ trackReferralShared: jest.fn() }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }));

import { cleanup, fireEvent } from '@testing-library/react-native';
import { renderWithProviders } from '@/__tests__/test-utils';
import { ThemeProvider } from '@/contexts/ThemeContext';
import i18n from '@/i18n';
import type { ActiveBonus, BonusDetail, BonusReferral } from '@/utils/referralBonus';
import { ReferralBonusEntry } from './ReferralBonusEntryCard';
import { ReferralBonusView } from './ReferralBonusView';

const base = {"campaign":{"id":"11111111-2222-4333-8444-555555555555","countryCode":"CM","timezone":"Africa/Douala","currency":"XAF","amount":5000,"minItems":5,"maxPerReferrer":5,"startsAt":"2027-01-04T08:00:00Z","endsAt":"2027-01-31T22:59:00Z","state":"live","endReason":null,"persona":"agent"},"referralCode":"K7M4QX","earnedCount":0,"earnedAmount":0,"payoutPhone":null,"referrals":[]} as BonusDetail;
const referrals = [{"businessId":"b1","businessName":"Boutique Étoile","signedUpAt":"2027-01-06T10:00:00Z","stage":"items","reason":null,"rejectionReason":null,"contractSigned":true,"approvedItems":3,"payoutStatus":null,"settledAt":null,"reminderPhone":"+237670000000"},{"businessId":"b2","businessName":"Chez Mama Rose","signedUpAt":"2027-01-06T10:00:00Z","stage":"contract","reason":null,"rejectionReason":null,"contractSigned":false,"approvedItems":0,"payoutStatus":null,"settledAt":null,"reminderPhone":"+237670000000"},{"businessId":"b3","businessName":"Marché Akwa","signedUpAt":"2027-01-06T10:00:00Z","stage":"qualified","reason":null,"rejectionReason":null,"contractSigned":true,"approvedItems":6,"payoutStatus":"paid","settledAt":null,"reminderPhone":null}] as BonusReferral[];
const now = Date.parse('2027-01-12T08:00:00Z');

async function show(detail: BonusDetail) {
  const fns = { onCopy: jest.fn(), onShareWhatsapp: jest.fn(), onShare: jest.fn(), onRemind: jest.fn(), onEditPhone: jest.fn() };
  const view = await renderWithProviders(
    <ThemeProvider><ReferralBonusView detail={detail} now={now} copied={false} {...fns} /></ThemeProvider>
  );
  return { view, fns };
}

describe('ReferralBonusView', () => {
  beforeEach(async () => { await i18n.changeLanguage('en'); });
  afterEach(() => cleanup());

  it('shows an agent the steps, the extra commission and the phone prompt', async () => {
    const { view, fns } = await show(base);
    expect(view.getByText('K7M4QX')).toBeTruthy();
    expect(view.getByText('They add at least 5 items')).toBeTruthy();
    expect(view.getByTestId('bonus-agent-extra')).toBeTruthy();
    await fireEvent.press(view.getByTestId('bonus-phone'));
    await fireEvent.press(view.getByTestId('bonus-whatsapp'));
    expect(fns.onEditPhone).toHaveBeenCalled();
    expect(fns.onShareWhatsapp).toHaveBeenCalled();
  });

  it('uses business copy without the commission', async () => {
    await i18n.changeLanguage('fr');
    const { view } = await show({ ...base, campaign: { ...base.campaign, persona: 'business' } });
    expect(view.queryByTestId('bonus-agent-extra')).toBeNull();
    expect(view.queryByText(/10\s?%/)).toBeNull();
    expect(view.getByText(/Recommandez Rendasua/)).toBeTruthy();
  });

  it('tracks referrals', async () => {
    const { view, fns } = await show({ ...base, referrals, earnedCount: 1, earnedAmount: 5000, payoutPhone: '•••• 4821' });
    expect(view.getByText('3 of 5 items approved')).toBeTruthy();
    expect(view.getByText('Contract still needed')).toBeTruthy();
    expect(view.getByText('1 of 5 bonuses')).toBeTruthy();
    await fireEvent.press(view.getAllByText('Send a reminder')[0]);
    expect(fns.onRemind).toHaveBeenCalledWith(referrals[0]);
  });

  it('explains a rejection', async () => {
    const rejected: BonusReferral = { ...referrals[0], stage: 'ineligible', reason: 'rejected', rejectionReason: 'summary', rejectionCodes: ['images_blurry'], rejectionNote: 'See photo 2', reminderPhone: null };
    const { view } = await show({ ...base, referrals: [rejected] });
    expect(view.getByText('Referral not approved')).toBeTruthy();
    expect(view.getByText('• Images blurry\n• See photo 2')).toBeTruthy();
  });

  it('closes sharing once ended', async () => {
    const { view } = await show({ ...base, referrals, campaign: { ...base.campaign, state: 'ended', endReason: 'budget_exhausted' } });
    expect(view.queryByTestId('bonus-copy')).toBeNull();
    expect(view.queryByText('Send a reminder')).toBeNull();
    expect(view.getAllByText('Not completed in time')).toHaveLength(2);
  });

  it('opens from the Home card', async () => {
    const onOpen = jest.fn();
    const bonus: ActiveBonus = { ...base.campaign, persona: 'business', referralCode: 'K7M4QX' };
    const view = await renderWithProviders(<ThemeProvider><ReferralBonusEntry bonus={bonus} onOpen={onOpen} /></ThemeProvider>);
    expect(view.getByText('K7M4QX')).toBeTruthy();
    await fireEvent.press(view.getByTestId('bonus-entry-open'));
    expect(onOpen).toHaveBeenCalled();
  });
});

import { cleanup, fireEvent } from '@testing-library/react-native';
import { renderWithProviders } from '@/__tests__/test-utils';
import { ThemeProvider } from '@/contexts/ThemeContext';
import i18n from '@/i18n';
import type { ReferredBusinessFollowUp } from '@/types/referredBusiness';
import type { BonusHistory, BonusPersona } from '@/utils/referralBonus';
import { MyReferralsLink } from './MyReferralsLink';
import { MyReferralsView } from './MyReferralsView';

const full = {"referralCode":"K7M4QX","persona":"business","live":{"id":"live1","countryCode":"CM","timezone":"Africa/Douala","currency":"XAF","amount":5000,"minItems":5,"maxPerReferrer":null,"startsAt":"2026-12-20T08:00:00Z","endsAt":"2027-01-31T22:59:00Z","state":"live","endReason":null,"persona":"business","referralCode":"K7M4QX"},"campaigns":[{"campaign":{"id":"c1","countryCode":"CM","timezone":"Africa/Douala","currency":"XAF","amount":5000,"minItems":5,"maxPerReferrer":null,"startsAt":"2026-11-02T08:00:00Z","endsAt":"2026-11-30T22:59:00Z","state":"ended","endReason":"expired","persona":"business"},"earnedCount":4,"earnedAmount":20000,"hasMoreReferrals":false,"referrals":[{"businessId":"b1","businessName":"Boutique Étoile","signedUpAt":"2026-11-06T10:00:00Z","outcome":"approved","reason":null,"rejectionReason":null,"contractSigned":true,"itemsDone":true,"approvedItems":null,"amount":5000,"payoutStatus":"paid","payoutPhone":"•••• 4821","settledAt":"2026-11-10T10:00:00Z"},{"businessId":"b2","businessName":"Chez Mama Rose","signedUpAt":"2026-11-06T10:00:00Z","outcome":"approved","reason":null,"rejectionReason":null,"contractSigned":true,"itemsDone":true,"approvedItems":null,"amount":5000,"payoutStatus":"wallet","payoutPhone":null,"settledAt":"2026-11-10T10:00:00Z"},{"businessId":"b3","businessName":"Marché Akwa","signedUpAt":"2026-11-06T10:00:00Z","outcome":"approved","reason":null,"rejectionReason":null,"contractSigned":true,"itemsDone":true,"approvedItems":null,"amount":5000,"payoutStatus":"processing","payoutPhone":null,"settledAt":"2026-11-10T10:00:00Z"},{"businessId":"b4","businessName":"Saveurs du Wouri","signedUpAt":"2026-11-06T10:00:00Z","outcome":"approved","reason":null,"rejectionReason":null,"contractSigned":true,"itemsDone":true,"approvedItems":null,"amount":5000,"payoutStatus":"failed","payoutPhone":null,"settledAt":"2026-11-10T10:00:00Z"},{"businessId":"b5","businessName":"Mode Bonapriso","signedUpAt":"2026-11-06T10:00:00Z","outcome":"rejected","reason":"rejected","rejectionReason":null,"contractSigned":true,"itemsDone":true,"approvedItems":6,"amount":5000,"payoutStatus":null,"payoutPhone":null,"settledAt":null},{"businessId":"b6","businessName":"Épicerie Nkolbisson","signedUpAt":"2026-11-06T10:00:00Z","outcome":"missed","reason":null,"rejectionReason":null,"contractSigned":true,"itemsDone":false,"approvedItems":3,"amount":5000,"payoutStatus":null,"payoutPhone":null,"settledAt":null}]},{"campaign":{"id":"c2","countryCode":"CM","timezone":"Africa/Douala","currency":"XAF","amount":3000,"minItems":5,"maxPerReferrer":null,"startsAt":"2026-09-01T08:00:00Z","endsAt":"2026-09-30T22:59:00Z","state":"ended","endReason":"expired","persona":"business"},"earnedCount":0,"earnedAmount":0,"hasMoreReferrals":false,"referrals":[{"businessId":"b7","businessName":"Tech Bastos","signedUpAt":"2026-11-06T10:00:00Z","outcome":"ineligible","reason":"self_referral","rejectionReason":null,"contractSigned":true,"itemsDone":true,"approvedItems":5,"amount":5000,"payoutStatus":null,"payoutPhone":null,"settledAt":null}]}],"nextOffset":null} as unknown as BonusHistory;
const list = [{"businessId":"o1","businessName":"Fleurs de Bali","ownerFirstName":"Aïcha","ownerLastName":"N.","phone":"+237670000000","email":null,"lifecycleStatus":"active","followUpStatus":"active","itemsApproved":12,"itemsRejected":0,"itemsPending":1,"createdAt":"2026-08-01T10:00:00Z"}] as ReferredBusinessFollowUp[];
const empty: BonusHistory = { referralCode: 'K7M4QX', persona: 'business', live: null, campaigns: [], nextOffset: null };

async function show(history: BonusHistory, others: ReferredBusinessFollowUp[] = [], shell: BonusPersona = 'business') {
  const fns = { onCopy: jest.fn(), onShareWhatsapp: jest.fn(), onShare: jest.fn(), onOpenLive: jest.fn(), onLoadMore: jest.fn(), onRetry: jest.fn() };
  const view = await renderWithProviders(
    <ThemeProvider><MyReferralsView history={history} list={others} shell={shell} copied={false} {...fns} /></ThemeProvider>
  );
  return { view, fns };
}

describe('MyReferralsView', () => {
  beforeEach(async () => { await i18n.changeLanguage('en'); });
  afterEach(() => cleanup());

  it('shows the code and an empty state', async () => {
    const { view, fns } = await show(empty);
    expect(view.getByText('K7M4QX')).toBeTruthy();
    expect(view.getByTestId('my-referrals-empty')).toBeTruthy();
    expect(view.queryByTestId('my-referrals-live')).toBeNull();
    await fireEvent.press(view.getByTestId('my-referrals-copy'));
    await fireEvent.press(view.getByTestId('my-referrals-share'));
    expect(fns.onCopy).toHaveBeenCalled();
    expect(fns.onShare).toHaveBeenCalled();
  });

  it('shows the live offer, past results and payouts', async () => {
    const { view, fns } = await show({ ...full, nextOffset: 5 }, [...list, { ...list[0], businessId: 'b1', businessName: 'Duplicate' }]);
    await fireEvent.press(view.getByTestId('my-referrals-live'));
    expect(fns.onOpenLive).toHaveBeenCalledWith('live1');
    for (const s of ['paid', 'wallet', 'processing', 'failed']) expect(view.getByTestId('my-referrals-payout-' + s)).toBeTruthy();
    expect(view.getAllByText('Approved')).toHaveLength(4);
    expect(view.getByText('Not approved')).toBeTruthy();
    expect(view.getByLabelText('3 of 5 items approved: not done')).toBeTruthy();
    expect(view.getByText('Other referrals (1)')).toBeTruthy();
    expect(view.queryByText('Duplicate')).toBeNull();
    expect(view.queryByText('Tech Bastos')).toBeNull();
    await fireEvent.press(view.getByTestId('my-referrals-toggle-c2'));
    expect(view.getByText('Not eligible')).toBeTruthy();
    await fireEvent.press(view.getByTestId('my-referrals-more'));
    expect(fns.onLoadMore).toHaveBeenCalled();
  });

  it('keeps commission copy out of the business shell', async () => {
    await i18n.changeLanguage('fr');
    const withCommission = [{ ...list[0], commission: { status: 'pending', paidAmount: null, currency: 'XAF', paidAt: null } }] as unknown as ReferredBusinessFollowUp[];
    const { view } = await show(full, withCommission);
    expect(view.getByText('Offres de bonus passées')).toBeTruthy();
    expect(view.queryByText(/10\s?%/)).toBeNull();
  });

  it('shows why a referral was not approved', async () => {
    await i18n.changeLanguage('fr');
    const [c1] = full.campaigns;
    const rejected = { ...c1.referrals[4], rejectionReason: 'summary', rejectionCodes: ['images_blurry', 'prices_off'], rejectionNote: null };
    const { view } = await show({ ...full, campaigns: [{ ...c1, referrals: [rejected] }] });
    expect(view.getByText('• Images floues\n• Les prix semblent incorrects')).toBeTruthy();
  });

  it('opens from the agent link', async () => {
    const onOpen = jest.fn();
    const view = await renderWithProviders(<ThemeProvider><MyReferralsLink onOpen={onOpen} /></ThemeProvider>);
    await fireEvent.press(view.getByTestId('my-referrals-link'));
    expect(onOpen).toHaveBeenCalled();
  });
});

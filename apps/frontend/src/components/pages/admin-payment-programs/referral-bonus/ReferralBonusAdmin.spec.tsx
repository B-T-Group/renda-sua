import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { canReject, copyError, fromZoned, newForm, setupError, toInput, toZoned } from './model';
import { ReferralBonusAdmin } from './ReferralBonusAdmin';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ i18n: { language: 'en' }, t: (k: string) => k }) }));
const mockApi = { get: jest.fn(), post: jest.fn(), put: jest.fn(), delete: jest.fn() };
jest.mock('../../../../hooks/useApiClient', () => ({ useApiClient: () => mockApi }));

const api = mockApi;
const setup = {"markets":[{"code":"CM","name":"Cameroon","currency":"XAF","timezone":"Africa/Douala"},{"code":"GA","name":"Gabon","currency":"XAF","timezone":"Africa/Libreville"}],"defaults":{"pushTitleEn":"Earn {{amount}} per new business","pushBodyEn":"Bring a business to Rendasua. Get {{amount}} on Mobile Money once we approve it. Ends {{deadline}}.","pushTitleFr":"Gagnez {{amount}} par commerce","pushBodyFr":"Parrainez un commerce sur Rendasua. Recevez {{amount}} sur Mobile Money dès sa validation. Jusqu’au {{deadline}}.","businessPushTitleEn":"Earn {{amount}} per new business","businessPushBodyEn":"Know another business owner? Invite them to Rendasua and get {{amount}} on Mobile Money. Ends {{deadline}}.","businessPushTitleFr":"Gagnez {{amount}} par commerce","businessPushBodyFr":"Vous connaissez un autre commerçant ? Invitez-le sur Rendasua et recevez {{amount}} sur Mobile Money. Jusqu’au {{deadline}}."}};
const detail = {"campaign":{"id":"11111111-2222-4333-8444-555555555555","countryCode":"CM","timezone":"Africa/Douala","currency":"XAF","amount":5000,"minItems":5,"maxPerReferrer":5,"startsAt":"2027-01-04T08:00:00Z","endsAt":"2027-01-31T22:59:00Z","state":"live","endReason":null,"persona":"agent","pushTitleEn":"Earn {{amount}} per new business","pushBodyEn":"Bring a business to Rendasua. Get {{amount}} on Mobile Money once we approve it. Ends {{deadline}}.","pushTitleFr":"Gagnez {{amount}} par commerce","pushBodyFr":"Parrainez un commerce sur Rendasua. Recevez {{amount}} sur Mobile Money dès sa validation. Jusqu’au {{deadline}}.","businessPushTitleEn":"Earn {{amount}} per new business","businessPushBodyEn":"Know another business owner? Invite them to Rendasua and get {{amount}} on Mobile Money. Ends {{deadline}}.","businessPushTitleFr":"Gagnez {{amount}} par commerce","businessPushBodyFr":"Vous connaissez un autre commerçant ? Invitez-le sur Rendasua et recevez {{amount}} sur Mobile Money. Jusqu’au {{deadline}}.","name":"January referral push","status":"launched","personas":["agent","business"],"budget":500000,"committed":5000,"whatsappEnabled":true},"referrals":[{"businessId":"b1","businessName":"Boutique Étoile","signedUpAt":"2027-01-06T10:00:00Z","stage":"items","reason":null,"rejectionReason":null,"contractSigned":true,"approvedItems":3,"payoutStatus":null,"settledAt":null,"reminderPhone":"+237670000000","referrerName":"Amina Bello","referrerPersona":"agent","reviewStatus":null,"payoutNote":null},{"businessId":"b2","businessName":"Chez Mama Rose","signedUpAt":"2027-01-06T10:00:00Z","stage":"contract","reason":null,"rejectionReason":null,"contractSigned":false,"approvedItems":0,"payoutStatus":null,"settledAt":null,"reminderPhone":"+237670000000","referrerName":"Paul Ndongo","referrerPersona":"business","reviewStatus":null,"payoutNote":null},{"businessId":"b3","businessName":"Marché Akwa","signedUpAt":"2027-01-06T10:00:00Z","stage":"qualified","reason":null,"rejectionReason":null,"contractSigned":true,"approvedItems":6,"payoutStatus":"paid","settledAt":null,"reminderPhone":null,"referrerName":"Paul Ndongo","referrerPersona":"business","reviewStatus":null,"payoutNote":null},{"businessId":"b4","businessName":"Saveurs de Bonapriso","signedUpAt":"2027-01-06T10:00:00Z","stage":"review","reason":null,"rejectionReason":null,"contractSigned":true,"approvedItems":7,"payoutStatus":null,"settledAt":null,"reminderPhone":"+237670000000","referrerName":"Amina Bello","referrerPersona":"agent","reviewStatus":null,"payoutNote":null}],"notifications":{"total":420,"pushSent":380,"whatsappSent":400,"whatsappFailed":6}};

const review = {
  business: { id: 'b4', name: 'Saveurs de Bonapriso', logoUrl: null, isRestaurant: false, cuisine: null, mainInterest: 'sell_items', categories: ['Fashion'], city: 'Douala', country: 'CM', signedUpAt: '2027-01-06T10:00:00Z', contractSigned: true, contractSignedAt: null, storeId: 'loc1' },
  referrer: { name: 'Amina Bello', persona: 'agent', businessName: null, code: 'K7M4QX' },
  review: null, approvedItems: 7, totalItems: 2, nextOffset: 20,
  items: [{ id: 'i1', title: 'Wax dress', currency: 'XAF', clientPrice: 10000, netPrice: 9300, moderationStatus: 'approved', active: true, imageCount: 2,
    images: [{ id: 'p1', url: 'https://img/1.jpg', uploadedUrl: null }, { id: 'p2', url: 'https://img/2.jpg', uploadedUrl: 'https://img/raw.jpg' }] }],
};

describe('referral bonus model', () => {
  it('converts market time', () => {
    expect(toZoned('2027-01-31T22:59:00Z', 'Africa/Douala')).toBe('2027-01-31T23:59');
    expect(fromZoned('2027-01-31T23:59', 'Africa/Douala')).toBe('2027-01-31T22:59:00.000Z');
  });
  it('validates and maps the form', () => {
    const f = { ...newForm(setup), name: 'X' };
    expect(setupError(f, 'Africa/Douala')).toBeNull();
    expect(setupError({ ...f, personas: [] }, 'Africa/Douala')).toBe('v_audience');
    expect(setupError({ ...f, budget: '10' }, 'Africa/Douala')).toBe('v_budget');
    expect(copyError({ ...f, pushBodyEn: '{{name}}' })).toBe('v_placeholder');
    const only = { ...f, personas: ['business' as const], pushBodyEn: '', cap: '' };
    expect(copyError(only)).toBeNull();
    expect(toInput(only, 'Africa/Douala', setup.defaults)).toMatchObject({ pushBodyEn: setup.defaults.pushBodyEn, maxBountiesPerReferrer: null, bountyAmount: 5000 });
  });
  it('does not allow rejecting an approved referral', () => {
    const campaign = detail.campaign as any;
    const pending = { ...detail.referrals[3], payoutStatus: null, reviewStatus: null };
    expect(canReject(campaign, pending as any)).toBe(true);
    expect(canReject(campaign, { ...pending, reviewStatus: 'approved', stage: 'qualified' } as any)).toBe(false);
  });
});

describe('ReferralBonusAdmin', () => {
  beforeEach(() => {
    api.get.mockReset(); api.post.mockReset();
    api.get.mockImplementation(async (url: string) => ({
      data: url.includes('/items?offset=') ? { items: [{ ...review.items[0], id: 'i2', title: 'Second item' }], nextOffset: null } : url.includes('/referrals/') ? review : url.endsWith('/setup') ? setup : url.includes('/audience') ? { agents: 240, businesses: 180, total: 420 } : url.endsWith('referral-bounties') ? [detail.campaign] : detail,
    }));
  });

  it('creates and launches only after confirmation', async () => {
    api.post.mockResolvedValue({ data: detail.campaign });
    render(<ReferralBonusAdmin />);
    fireEvent.click(screen.getByText('New referral bonus'));
    fireEvent.change(await screen.findByLabelText('Internal name'), { target: { value: 'Spring' } });
    fireEvent.click(screen.getByText('Continue'));
    fireEvent.click(screen.getByText('Continue'));
    fireEvent.click(screen.getByText('Launch campaign'));
    expect(api.post).not.toHaveBeenCalled();
    expect(await screen.findByText(/About 420 people/)).toBeTruthy();
    const buttons = screen.getAllByText('Launch campaign');
    fireEvent.click(buttons[buttons.length - 1]);
    expect(await screen.findByText('Campaign launched.')).toBeTruthy();
    expect(api.post.mock.calls[0][1].personas).toEqual(['agent', 'business']);
    expect(api.post.mock.calls[1][0]).toContain('/launch');
  });

  it('approves a referral waiting for review', async () => {
    api.post.mockResolvedValue({ data: { outcome: 'reserved' } });
    render(<ReferralBonusAdmin />);
    fireEvent.click(await screen.findByText('Open'));
    const [first] = await screen.findAllByText('Review');
    expect(api.get.mock.calls.some(([u]) => u.includes('/referrals/'))).toBe(false);
    fireEvent.click(first);
    expect(await screen.findByText('K7M4QX')).toBeTruthy();
    expect(screen.getByText('Douala, Cameroon')).toBeTruthy();
    expect(screen.getByText('Open store page').closest('a')?.getAttribute('href')).toBe('/store/loc1');
    expect(screen.getByAltText('Wax dress').getAttribute('src')).toBe('https://img/1.jpg');
    fireEvent.click(screen.getByText('Show more items'));
    expect(await screen.findByText('Second item')).toBeTruthy();
    fireEvent.click(await screen.findByText('Approve & pay'));
    const buttons = screen.getAllByText('Approve & pay');
    fireEvent.click(buttons[buttons.length - 1]);
    await waitFor(() => expect(api.post).toHaveBeenCalledWith(expect.stringContaining('/referrals/b4/review'), { decision: 'approve' }));
    expect(await screen.findByText(/payment is on its way/)).toBeTruthy();
  });

  it('browses photos and rejects with quick reasons', async () => {
    api.post.mockResolvedValue({ data: { outcome: 'rejected' } });
    render(<ReferralBonusAdmin />);
    fireEvent.click(await screen.findByText('Open'));
    fireEvent.click((await screen.findAllByText('Review'))[0]);
    fireEvent.click(await screen.findByLabelText('Enlarge photo of Wax dress'));
    fireEvent.click(screen.getByLabelText('Next photo'));
    fireEvent.click(screen.getByText('Show photo before enhancement'));
    expect(screen.getAllByAltText('Wax dress').map((i) => i.getAttribute('src'))).toContain('https://img/raw.jpg');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.click(await screen.findByText('Reject'));
    const confirm = screen.getByText('Reject referral').closest('button') as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    fireEvent.click(screen.getByText('Images blurry'));
    fireEvent.click(screen.getByText('Prices don’t seem right'));
    expect(confirm.disabled).toBe(false);
    fireEvent.change(screen.getByLabelText('Note (optional)'), { target: { value: ' See photo 2 ' } });
    fireEvent.click(confirm);
    await waitFor(() => expect(api.post).toHaveBeenCalledWith(expect.stringContaining('/referrals/b4/review'), { decision: 'reject', reasonCodes: ['images_blurry', 'prices_off'], reason: 'See photo 2' }));
    expect(await screen.findByText('Referral rejected.')).toBeTruthy();
  });
});

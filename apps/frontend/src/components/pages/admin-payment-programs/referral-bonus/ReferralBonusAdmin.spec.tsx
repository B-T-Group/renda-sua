import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useApiClient } from '../../../../hooks/useApiClient';
import { copyError, fromZoned, newForm, setupError, toInput, toZoned } from './model';
import { ReferralBonusAdmin } from './ReferralBonusAdmin';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ i18n: { language: 'en' }, t: (k: string) => k }) }));
jest.mock('../../../../hooks/useApiClient', () => {
  const client = { get: jest.fn(), post: jest.fn(), put: jest.fn(), delete: jest.fn() };
  return { useApiClient: () => client };
});

const api = useApiClient() as unknown as Record<'get' | 'post', jest.Mock>;
const setup = {"markets":[{"code":"CM","name":"Cameroon","currency":"XAF","timezone":"Africa/Douala"},{"code":"GA","name":"Gabon","currency":"XAF","timezone":"Africa/Libreville"}],"defaults":{"pushTitleEn":"Earn {{amount}} per new business","pushBodyEn":"Bring a business to Rendasua. Get {{amount}} on Mobile Money once we approve it. Ends {{deadline}}.","pushTitleFr":"Gagnez {{amount}} par commerce","pushBodyFr":"Parrainez un commerce sur Rendasua. Recevez {{amount}} sur Mobile Money dès sa validation. Jusqu’au {{deadline}}.","businessPushTitleEn":"Earn {{amount}} per new business","businessPushBodyEn":"Know another business owner? Invite them to Rendasua and get {{amount}} on Mobile Money. Ends {{deadline}}.","businessPushTitleFr":"Gagnez {{amount}} par commerce","businessPushBodyFr":"Vous connaissez un autre commerçant ? Invitez-le sur Rendasua et recevez {{amount}} sur Mobile Money. Jusqu’au {{deadline}}."}};
const detail = {"campaign":{"id":"11111111-2222-4333-8444-555555555555","countryCode":"CM","timezone":"Africa/Douala","currency":"XAF","amount":5000,"minItems":5,"maxPerReferrer":5,"requiresAdminReview":true,"startsAt":"2027-01-04T08:00:00Z","endsAt":"2027-01-31T22:59:00Z","state":"live","endReason":null,"persona":"agent","pushTitleEn":"Earn {{amount}} per new business","pushBodyEn":"Bring a business to Rendasua. Get {{amount}} on Mobile Money once we approve it. Ends {{deadline}}.","pushTitleFr":"Gagnez {{amount}} par commerce","pushBodyFr":"Parrainez un commerce sur Rendasua. Recevez {{amount}} sur Mobile Money dès sa validation. Jusqu’au {{deadline}}.","businessPushTitleEn":"Earn {{amount}} per new business","businessPushBodyEn":"Know another business owner? Invite them to Rendasua and get {{amount}} on Mobile Money. Ends {{deadline}}.","businessPushTitleFr":"Gagnez {{amount}} par commerce","businessPushBodyFr":"Vous connaissez un autre commerçant ? Invitez-le sur Rendasua et recevez {{amount}} sur Mobile Money. Jusqu’au {{deadline}}.","name":"January referral push","status":"launched","personas":["agent","business"],"budget":500000,"committed":5000,"whatsappEnabled":true},"referrals":[{"businessId":"b1","businessName":"Boutique Étoile","signedUpAt":"2027-01-06T10:00:00Z","stage":"items","reason":null,"rejectionReason":null,"contractSigned":true,"idUploaded":true,"idApproved":true,"approvedItems":3,"payoutStatus":null,"settledAt":null,"reminderPhone":"+237670000000","referrerName":"Amina Bello","referrerPersona":"agent","reviewStatus":null,"payoutNote":null},{"businessId":"b2","businessName":"Chez Mama Rose","signedUpAt":"2027-01-06T10:00:00Z","stage":"contract_id","reason":null,"rejectionReason":null,"contractSigned":true,"idUploaded":false,"idApproved":false,"approvedItems":0,"payoutStatus":null,"settledAt":null,"reminderPhone":"+237670000000","referrerName":"Paul Ndongo","referrerPersona":"business","reviewStatus":null,"payoutNote":null},{"businessId":"b3","businessName":"Marché Akwa","signedUpAt":"2027-01-06T10:00:00Z","stage":"qualified","reason":null,"rejectionReason":null,"contractSigned":true,"idUploaded":true,"idApproved":true,"approvedItems":6,"payoutStatus":"paid","settledAt":null,"reminderPhone":null,"referrerName":"Paul Ndongo","referrerPersona":"business","reviewStatus":null,"payoutNote":null},{"businessId":"b4","businessName":"Saveurs de Bonapriso","signedUpAt":"2027-01-06T10:00:00Z","stage":"review","reason":null,"rejectionReason":null,"contractSigned":true,"idUploaded":true,"idApproved":true,"approvedItems":7,"payoutStatus":null,"settledAt":null,"reminderPhone":"+237670000000","referrerName":"Amina Bello","referrerPersona":"agent","reviewStatus":null,"payoutNote":null}],"notifications":{"total":420,"pushSent":380,"whatsappSent":400,"whatsappFailed":6}};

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
});

describe('ReferralBonusAdmin', () => {
  beforeEach(() => {
    api.get.mockReset(); api.post.mockReset();
    api.get.mockImplementation(async (url: string) => ({
      data: url.endsWith('/setup') ? setup : url.includes('/audience') ? { agents: 240, businesses: 180, total: 420 } : url.endsWith('referral-bounties') ? [detail.campaign] : detail,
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
    fireEvent.click(await screen.findByText('Approve & pay'));
    const buttons = screen.getAllByText('Approve & pay');
    fireEvent.click(buttons[buttons.length - 1]);
    await waitFor(() => expect(api.post).toHaveBeenCalledWith(expect.stringContaining('/referrals/b4/review'), { decision: 'approve' }));
    expect(await screen.findByText(/payment is on its way/)).toBeTruthy();
  });
});

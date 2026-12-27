import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import AgentAgreementPage from './AgentAgreementPage';

const mockLogout = jest.fn();
const mockSubmit = jest.fn();
let mockProfile: unknown = null;
let mockProfileLoading = false;

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, d?: string | Record<string, unknown>) => (typeof d === 'string' ? d : key),
    i18n: { language: 'en', changeLanguage: jest.fn() },
  }),
}));
jest.mock('../../contexts/SessionAuthContext', () => ({ useSessionAuth: () => ({ logout: mockLogout }) }));
jest.mock('../../contexts/AgentContractContext', () => ({
  useAgentContractContext: () => ({
    status: {
      signed: false,
      status: 'not_sent',
      signerEmail: 'a@b.co',
      missingEmail: false,
      needsNationality: true,
      needsIdNumber: true,
      needsIdDetails: true,
      needsActivity: true,
    },
    loading: false,
    error: null,
    submit: mockSubmit,
    releaseLock: jest.fn(),
  }),
}));
jest.mock('../../contexts/UserProfileContext', () => ({
  useUserProfileContext: () => ({
    profile: mockProfile,
    loading: mockProfileLoading,
    refetch: jest.fn(),
  }),
}));
jest.mock('../../hooks/useApiClient', () => ({ useApiClient: () => ({ get: jest.fn(), put: jest.fn() }) }));
jest.mock('../../hooks/useSupportedCountries', () => ({
  useSupportedCountries: () => ({
    countries: [{ code: 'CA', name: 'Canada', signupEnabled: true }],
    loading: false,
  }),
}));
jest.mock('../agent/AgentAgreementIllustration', () => ({ AgentAgreementIllustration: () => null }));
jest.mock('../agent/SignatureCheckPanel', () => ({ SignatureCheckPanel: () => null }));

function page() {
  return (
    <MemoryRouter>
      <AgentAgreementPage />
    </MemoryRouter>
  );
}

function fillDetails() {
  fireEvent.mouseDown(screen.getByRole('combobox', { name: /ID type/ }));
  fireEvent.click(screen.getByRole('option', { name: 'Passport' }));
  fireEvent.change(screen.getByLabelText(/ID number/), {
    target: { value: 'AB123' },
  });
  fireEvent.change(screen.getByLabelText(/Issue date/), {
    target: { value: '2020-01-15' },
  });
  fireEvent.change(screen.getByLabelText(/Expiry date/), {
    target: { value: '2030-01-15' },
  });
}

function sendButton() {
  return screen.getByRole('button', {
    name: 'Email me the agreement',
  }) as HTMLButtonElement;
}

describe('AgentAgreementPage date pickers', () => {
  beforeEach(() => {
    mockProfile = {
      country: 'CA',
      agent: { id: 'agent-1', focus: 'both', focus_confirmed_at: '2026-12-27' },
    };
    mockProfileLoading = false;
    mockSubmit.mockClear();
  });

  it('uses date inputs with bounds and submits the selected dates', () => {
    render(page());
    fillDetails();
    const issue = screen.getByTestId(
      'agent-agreement-id-issue-date'
    ) as HTMLInputElement;
    const expiry = screen.getByTestId(
      'agent-agreement-id-expiry'
    ) as HTMLInputElement;
    const now = new Date();
    const today = [
      now.getFullYear(),
      String(now.getMonth() + 1).padStart(2, '0'),
      String(now.getDate()).padStart(2, '0'),
    ].join('-');
    expect(issue.type).toBe('date');
    expect(expiry.type).toBe('date');
    expect(issue.max).toBe(today);
    expect(expiry.min).toBe('2020-01-15');

    fireEvent.change(expiry, { target: { value: '2019-12-31' } });
    expect(sendButton().disabled).toBe(true);
    expect(
      screen.getByText('The expiry date must be on or after the issue date.')
    ).toBeTruthy();

    fireEvent.change(expiry, { target: { value: '2030-01-15' } });
    fireEvent.click(sendButton());
    expect(mockSubmit).toHaveBeenCalledWith(
      'ensure',
      expect.objectContaining({
        idIssueDate: '2020-01-15',
        idExpiryDate: '2030-01-15',
      })
    );
  });
});

describe('AgentAgreementPage', () => {
  beforeEach(() => {
    mockSubmit.mockClear();
    mockProfile = null;
    mockProfileLoading = false;
  });

  it.each([
    ['commercial', '2026-12-27T10:00:00Z', 'business_development'],
    ['delivery', '2026-12-27T10:00:00Z', 'courier'],
    ['both', '2026-12-27T10:00:00Z', 'both'],
    ['commercial', null, 'business_development'],
    ['delivery', null, 'courier'],
  ])(
    'uses saved focus %s (confirmed: %s) without asking again',
    (focus, confirmed, activity) => {
      mockProfile = {
        country: 'CA',
        agent: { id: 'agent-1', focus, focus_confirmed_at: confirmed },
      };
      render(page());

      expect(screen.queryByTestId('agent-agreement-activity')).toBeNull();
      expect(screen.queryByRole('radio')).toBeNull();
      expect(sendButton().disabled).toBe(true);
      fillDetails();
      expect(sendButton().disabled).toBe(false);
      fireEvent.click(sendButton());
      expect(mockSubmit).toHaveBeenCalledWith(
        'ensure',
        expect.objectContaining({
          activity,
          nationality: 'Canada',
          idNumber: 'AB123',
        })
      );
    }
  );

  it.each([
    [
      'default focus never chosen',
      { id: 'agent-1', focus: 'both', focus_confirmed_at: null },
    ],
    ['missing focus', { id: 'agent-1' }],
    ['null focus', { id: 'agent-1', focus: null, focus_confirmed_at: null }],
    [
      'unknown focus',
      { id: 'agent-1', focus: 'unknown', focus_confirmed_at: '2026-12-27' },
    ],
  ])(
    'asks for an activity when there is no saved focus: %s',
    (_name, agent) => {
      mockProfile = { country: 'CA', agent };
      render(page());
      fillDetails();

      expect(screen.getByTestId('agent-agreement-activity')).toBeTruthy();
      expect(sendButton().disabled).toBe(true);
      fireEvent.click(screen.getByLabelText('Courier'));
      expect(sendButton().disabled).toBe(false);
      fireEvent.click(sendButton());
      expect(mockSubmit).toHaveBeenCalledWith(
        'ensure',
        expect.objectContaining({ activity: 'courier' })
      );
    }
  );

  it('hides the selector and blocks sending until the profile loads', () => {
    mockProfileLoading = true;
    const view = render(page());
    expect(screen.queryByTestId('agent-agreement-activity')).toBeNull();

    mockProfileLoading = false;
    mockProfile = {
      country: 'CA',
      agent: {
        id: 'agent-1',
        focus: 'delivery',
        focus_confirmed_at: '2026-12-27',
      },
    };
    view.rerender(page());
    expect(screen.queryByTestId('agent-agreement-activity')).toBeNull();
  });

  it('has a Log out button that signs the agent out', () => {
    render(
      <MemoryRouter>
        <AgentAgreementPage />
      </MemoryRouter>
    );
    fireEvent.click(screen.getByTestId('agent-agreement-logout'));
    expect(mockLogout).toHaveBeenCalledTimes(1);
  });

  it('asks for ID details and one activity before sending', () => {
    render(
      <MemoryRouter>
        <AgentAgreementPage />
      </MemoryRouter>
    );
    expect(screen.getByRole('combobox', { name: /ID type/ })).toBeTruthy();
    expect(screen.getByLabelText(/ID number/)).toBeTruthy();
    expect(screen.getByLabelText(/Issue date/)).toBeTruthy();
    expect(screen.getByLabelText(/Expiry date/)).toBeTruthy();
    expect(screen.getByLabelText('Business Development Agent')).toBeTruthy();
    expect(screen.getByLabelText('Courier')).toBeTruthy();
    expect(screen.getByLabelText('Both')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Email me the agreement' })).toBeTruthy();
  });
});

import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import AgentAgreementPage from './AgentAgreementPage';

const mockLogout = jest.fn();

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, d?: string | Record<string, unknown>) => (typeof d === 'string' ? d : key),
    i18n: { language: 'en', changeLanguage: jest.fn() },
  }),
}));
jest.mock('../../contexts/SessionAuthContext', () => ({ useSessionAuth: () => ({ logout: mockLogout }) }));
jest.mock('../../contexts/AgentContractContext', () => ({
  useAgentContractContext: () => ({
    status: { signed: false, status: 'not_sent', signerEmail: 'a@b.co', missingEmail: false },
    loading: false,
    error: null,
    submit: jest.fn(),
    releaseLock: jest.fn(),
  }),
}));
jest.mock('../../contexts/UserProfileContext', () => ({
  useUserProfileContext: () => ({ profile: null, refetch: jest.fn() }),
}));
jest.mock('../../hooks/useApiClient', () => ({ useApiClient: () => ({ get: jest.fn(), put: jest.fn() }) }));
jest.mock('../../hooks/useSupportedCountries', () => ({
  useSupportedCountries: () => ({ countries: [], loading: false }),
}));
jest.mock('../agent/AgentAgreementIllustration', () => ({ AgentAgreementIllustration: () => null }));
jest.mock('../agent/SignatureCheckPanel', () => ({ SignatureCheckPanel: () => null }));

describe('AgentAgreementPage', () => {
  it('has a Log out button that signs the agent out', () => {
    render(
      <MemoryRouter>
        <AgentAgreementPage />
      </MemoryRouter>
    );
    fireEvent.click(screen.getByTestId('agent-agreement-logout'));
    expect(mockLogout).toHaveBeenCalledTimes(1);
  });
});

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { CameroonAgreementTerms } from '../business/CameroonAgreementTerms';
import { BusinessMerchantAgreementPage } from './BusinessMerchantAgreementPage';

const mockGet = jest.fn();
const mockPost = jest.fn();
const mockClient = { get: mockGet, post: mockPost };
let mockProfile: Record<string, unknown> | null;

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_key: string, fallback?: string) => fallback ?? _key,
    i18n: { language: 'en' },
  }),
}));
jest.mock('../../hooks/useApiClient', () => ({
  useApiClient: () => mockClient,
}));
jest.mock('../../contexts/UserProfileContext', () => ({
  useUserProfileContext: () => ({ profile: mockProfile }),
  useOptionalUserProfileContext: () => ({ profile: mockProfile }),
}));
jest.mock('../../utils/dashboardDataCache', () => ({
  markVerificationStatusOutdated: jest.fn(),
}));
jest.mock('../../utils/signedContractPdf', () => ({
  resolveSignedPdfUrl: jest.fn(),
}));

function mockApi(cameroon: boolean, updateAvailable = cameroon) {
  mockGet.mockImplementation(async (url: string) => {
    if (url === '/business-verification/status') {
      return {
        data: {
          success: true,
          data: {
            contract: {
              complete: true,
              boldSignEnabled: false,
              canDownload: false,
              contractId: null,
            },
            steps: { agreement: { complete: true } },
            ...(cameroon
              ? {
                  cameroonAgreement: {
                    version: '2027-01-1-cm',
                    updateAvailable,
                  },
                }
              : {}),
          },
        },
      };
    }
    return {
      data: {
        success: true,
        data: {
          html: cameroon
            ? '<p>Cameroon agreement text</p>'
            : '<p>General agreement text</p>',
          version: cameroon ? '2027-01-1-cm' : '2026-12-3',
          locale: 'en',
        },
      },
    };
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  localStorage.clear();
  mockProfile = {
    first_name: 'Jean',
    last_name: 'Exemple',
    email: 'contact@example.com',
    business: { id: 'b1', name: 'Boutique Exemple' },
  };
  window.scrollTo = jest.fn();
  (
    globalThis as unknown as { IntersectionObserver?: unknown }
  ).IntersectionObserver = undefined;
});

describe('optional Cameroon agreement update', () => {
  it('lets an existing Cameroon merchant review, go back, and accept the update', async () => {
    mockApi(true);
    mockPost.mockResolvedValue({
      data: { success: true, data: { pdfGenerated: true } },
    });
    render(
      <MemoryRouter>
        <BusinessMerchantAgreementPage />
      </MemoryRouter>
    );

    fireEvent.click(
      await screen.findByRole('button', { name: 'Review updated agreement' })
    );
    expect(await screen.findByText('Cameroon agreement text')).toBeTruthy();

    fireEvent.click(
      screen.getByRole('button', { name: 'Back to signed agreement' })
    );
    expect(
      screen.getByRole('button', { name: 'View signed contract' })
    ).toBeTruthy();

    fireEvent.click(
      screen.getByRole('button', { name: 'Review updated agreement' })
    );
    await screen.findByText('Cameroon agreement text');
    fireEvent(window, new Event('scroll'));
    const accept = screen.getByRole('button', {
      name: 'Accept agreement',
    }) as HTMLButtonElement;
    await waitFor(() => expect(accept.disabled).toBe(false));
    fireEvent.click(accept);

    await waitFor(() =>
      expect(mockPost).toHaveBeenCalledWith(
        '/business-verification/merchant-agreement/accept',
        expect.objectContaining({ agreementVersion: '2027-01-1-cm' })
      )
    );
  });

  it.each([
    [false, false],
    [true, false],
  ])(
    'does not offer an update (Cameroon: %s, update available: %s)',
    async (cameroon, available) => {
      mockApi(cameroon, available);
      render(
        <MemoryRouter>
          <BusinessMerchantAgreementPage />
        </MemoryRouter>
      );
      await screen.findByRole('button', { name: 'View signed contract' });
      expect(
        screen.queryByRole('button', { name: 'Review updated agreement' })
      ).toBeNull();
    }
  );
});

describe('Cameroon agreement in Terms', () => {
  it('shows the Cameroon agreement to a Cameroon merchant', async () => {
    mockApi(true);
    render(
      <MemoryRouter>
        <CameroonAgreementTerms />
      </MemoryRouter>
    );
    fireEvent.click(
      await screen.findByRole('button', { name: 'Read the Cameroon agreement' })
    );
    expect(screen.getByText('Cameroon agreement text')).toBeTruthy();
  });

  it('shows nothing extra for other markets', async () => {
    mockApi(false);
    const { container } = render(
      <MemoryRouter>
        <CameroonAgreementTerms />
      </MemoryRouter>
    );
    await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(1));
    expect(container.textContent).toBe('');
  });

  it('makes no request for signed-out visitors', () => {
    mockProfile = null;
    render(
      <MemoryRouter>
        <CameroonAgreementTerms />
      </MemoryRouter>
    );
    expect(mockGet).not.toHaveBeenCalled();
  });
});

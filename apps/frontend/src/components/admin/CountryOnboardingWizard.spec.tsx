import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { CountryOnboardingWizard } from './CountryOnboardingWizard';

const mockGet = jest.fn();
const mockPost = jest.fn();

jest.mock('../../hooks/useApiClient', () => ({
  useApiClient: () => ({
    get: mockGet,
    post: mockPost,
  }),
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: string | { defaultValue?: string }) =>
      typeof opts === 'string' ? opts : opts?.defaultValue ?? key,
  }),
}));

describe('CountryOnboardingWizard', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGet.mockResolvedValue({
      data: {
        success: true,
        countries: [
          {
            countryCode: 'CM',
            countryName: 'Cameroon',
            defaultCurrency: 'XAF',
            dialCode: '+237',
            defaultLanguage: 'fr',
            timezone: 'Africa/Douala',
            marketRegion: 'africa',
            paymentRail: 'mobile_money',
            verificationFlow: 'national_id',
            launchStatus: 'live',
            signupEnabled: true,
            postalCodeRequired: false,
            boostEnabled: true,
            cashAtPickupEnabled: true,
            maxCashOrderAmount: null,
            regionsCount: 10,
            activeRegionsCount: 10,
            latestRun: null,
          },
        ],
      },
    });
  });

  it('auto-enables Cash at Pickup badge for Senegal (non-Stripe) and switches to Stripe Connect for GB', async () => {
    render(<CountryOnboardingWizard />);

    await waitFor(() => {
      expect(mockGet).toHaveBeenCalledWith('/admin/countries');
    });

    expect(screen.getByTestId('payment-rail-badge').textContent).toContain(
      'Cash at Pickup auto-enabled'
    );

    const isoInput = screen.getByLabelText('ISO code');
    fireEvent.change(isoInput, { target: { value: 'GB' } });

    expect(screen.getByTestId('payment-rail-badge').textContent).toContain(
      'Stripe Connect rail'
    );
  });

  it('runs dry-run preview and commits with previewToken and Idempotency-Key', async () => {
    mockPost
      .mockResolvedValueOnce({
        data: {
          success: true,
          data: {
            dryRun: true,
            countryCode: 'SN',
            countryName: 'Senegal',
            paymentRail: 'cash_only',
            cashAtPickupEnabled: true,
            launchStatus: 'preview',
            previewToken: 'tok-sn-12345',
            validationErrors: [],
            diffRows: [
              {
                id: 'master',
                table: 'country_onboarding_configs',
                group: 'country',
                count: 1,
                value: 'country_code = SN; cash_at_pickup_enabled = true',
                action: 'Create',
              },
            ],
            counts: {
              create: 1,
              update: 0,
              keepExisting: 0,
              unchanged: 0,
              reuseShared: 0,
            },
            readinessChecks: [
              {
                id: 'rail',
                label: 'Payment rail & checkout',
                status: 'ready',
                detail: 'Non-Stripe rail — Cash at Pickup enabled.',
              },
            ],
          },
        },
      })
      .mockResolvedValueOnce({
        data: {
          success: true,
          data: {
            dryRun: false,
            countryCode: 'SN',
            countryName: 'Senegal',
            paymentRail: 'cash_only',
            cashAtPickupEnabled: true,
            launchStatus: 'preview',
            previewToken: 'tok-sn-12345',
            validationErrors: [],
            diffRows: [],
            counts: {
              create: 1,
              update: 0,
              keepExisting: 0,
              unchanged: 0,
              reuseShared: 0,
            },
            readinessChecks: [],
            runId: 'run-1',
          },
        },
      });

    render(<CountryOnboardingWizard />);

    fireEvent.click(screen.getByText('Review country setup (dry run)'));

    await waitFor(() => {
      expect(mockPost).toHaveBeenCalledWith(
        '/admin/countries/onboard',
        expect.objectContaining({
          dryRun: true,
          countryCode: 'SN',
          cashOnPickup: expect.objectContaining({ enabled: true }),
        })
      );
    });

    expect(
      await screen.findByText('country_onboarding_configs')
    ).toBeInTheDocument();

    fireEvent.click(screen.getByText('Create country'));
    fireEvent.click(screen.getByText('Create Senegal configuration'));

    await waitFor(() => {
      expect(mockPost).toHaveBeenCalledWith(
        '/admin/countries/onboard',
        expect.objectContaining({
          dryRun: false,
          countryCode: 'SN',
          previewToken: 'tok-sn-12345',
        }),
        expect.objectContaining({
          headers: expect.objectContaining({
            'Idempotency-Key': expect.stringContaining('onboard:SN:'),
          }),
        })
      );
    });

    expect(
      await screen.findByText('Senegal (SN) saved in preview mode.')
    ).toBeInTheDocument();
  });
});

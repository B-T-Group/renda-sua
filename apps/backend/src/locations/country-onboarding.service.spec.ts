import { CountryOnboardingService } from './country-onboarding.service';
import { HasuraSystemService } from '../hasura/hasura-system.service';

describe('CountryOnboardingService fallbacks', () => {
  let hasura: { executeQuery: jest.Mock };
  let service: CountryOnboardingService;

  beforeEach(() => {
    hasura = { executeQuery: jest.fn() };
    service = new CountryOnboardingService(
      hasura as unknown as HasuraSystemService
    );
  });

  function expectSeededCfaMarkets(
    configs: Awaited<ReturnType<CountryOnboardingService['getAllConfigs']>>
  ) {
    const byCode = Object.fromEntries(
      configs.map((config) => [config.countryCode, config])
    );
    expect(byCode.TG).toEqual(expect.objectContaining({
      countryCode: 'TG',
      signupEnabled: true,
      postalCodeRequired: false,
      verificationFlow: 'national_id',
      defaultCurrency: 'XOF',
      paymentRail: 'cash_only',
      cashAtPickupEnabled: true,
    }));
    expect(byCode.BJ.defaultCurrency).toBe('XOF');
    expect(byCode.CI.defaultCurrency).toBe('XOF');
    expect(byCode.CG).toEqual(expect.objectContaining({
      countryCode: 'CG',
      signupEnabled: true,
      postalCodeRequired: false,
      verificationFlow: 'national_id',
      defaultCurrency: 'XAF',
    }));
    expect(byCode.CD).toEqual(expect.objectContaining({
      countryCode: 'CD',
      signupEnabled: true,
      postalCodeRequired: false,
      verificationFlow: 'national_id',
      defaultCurrency: 'CDF',
    }));
    expect(byCode.CM.defaultCurrency).toBe('XAF');
    expect(byCode.CA.verificationFlow).toBe('stripe_connect');
    expect(byCode.PH).toEqual(expect.objectContaining({
      countryCode: 'PH',
      signupEnabled: true,
      postalCodeRequired: true,
      verificationFlow: 'stripe_connect',
      defaultCurrency: 'PHP',
      paymentRail: 'stripe',
    }));
  }

  it('seeds Togo, Benin, Côte d\'Ivoire, and Congo when the table is empty', async () => {
    hasura.executeQuery.mockResolvedValue({ country_onboarding_configs: [] });

    const configs = await service.getAllConfigs();

    expectSeededCfaMarkets(configs);
    const codes = await service.getSignupEnabledCodes();
    expect(codes).toEqual(
      expect.arrayContaining(['TG', 'BJ', 'CI', 'CG', 'CD', 'CM', 'GA', 'US', 'CA', 'PH'])
    );
    expect(new Set(codes).size).toBe(codes.length);
    expect(codes.filter((code) => code === 'CD')).toEqual(['CD']);
    expect(codes.filter((code) => code === 'CG')).toEqual(['CG']);
  });

  it('uses the same seed when Hasura is unavailable', async () => {
    const warn = jest.spyOn((service as any).logger, 'warn').mockImplementation();
    hasura.executeQuery.mockRejectedValue(new Error('relation missing'));

    expectSeededCfaMarkets(await service.getAllConfigs());
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('using fallback: relation missing')
    );
  });

  it('prefers persisted rows over the hardcoded seed', async () => {
    hasura.executeQuery.mockResolvedValue({
      country_onboarding_configs: [
        {
          country_code: ' tg ',
          signup_enabled: false,
          postal_code_required: true,
          verification_flow: 'national_id',
          default_currency: 'XOF',
        },
      ],
    });

    await expect(service.getConfigForCountry('tg')).resolves.toEqual(expect.objectContaining({
      countryCode: 'TG',
      signupEnabled: false,
      postalCodeRequired: true,
      verificationFlow: 'national_id',
      defaultCurrency: 'XOF',
    }));
    await expect(service.getSignupEnabledCodes()).resolves.toEqual([]);
    await expect(service.getConfigForCountry('BJ')).resolves.toBeNull();
  });
});

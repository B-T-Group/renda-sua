import { ConfigService } from '@nestjs/config';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { PaymentRoutingService } from './payment-routing.service';

type MockHasuraSystemService = Pick<HasuraSystemService, 'executeQuery'>;
type MockConfigService = Pick<ConfigService, 'get'>;

describe('PaymentRoutingService', () => {
  let hasuraService: jest.Mocked<MockHasuraSystemService>;
  let configService: jest.Mocked<MockConfigService>;
  let service: PaymentRoutingService;

  beforeEach(() => {
    hasuraService = {
      executeQuery: jest.fn().mockResolvedValue({
        supported_payment_systems: [{ id: 'stripe-us' }],
      }),
    };
    configService = {
      get: jest.fn((key: string) =>
        key === 'stripe' ? { enabledCountries: ['US', 'CA', 'PH'] } : undefined
      ),
    };
    service = new PaymentRoutingService(
      hasuraService as HasuraSystemService,
      configService as ConfigService
    );
  });

  it('uses Stripe only when the country is configured and active in Hasura', async () => {
    await expect(service.resolveRailForCountry(' ca ')).resolves.toBe('stripe');

    expect(hasuraService.executeQuery).toHaveBeenCalledWith(
      expect.stringContaining('supported_payment_systems'),
      { country: 'CA' }
    );
  });

  it('uses Stripe for the Philippines when allowlisted and active in Hasura', async () => {
    await expect(service.resolveRailForCountry('ph')).resolves.toBe('stripe');

    expect(hasuraService.executeQuery).toHaveBeenCalledWith(
      expect.stringContaining('supported_payment_systems'),
      { country: 'PH' }
    );
  });

  it('falls back to mobile money when Stripe has no active row for the country', async () => {
    hasuraService.executeQuery.mockResolvedValueOnce({
      supported_payment_systems: [],
    });

    await expect(service.resolveRailForCountry('US')).resolves.toBe(
      'mobile_money'
    );
  });

  it('does not query Hasura for blank or unconfigured countries', async () => {
    await expect(service.resolveRailForCountry(undefined)).resolves.toBe(
      'mobile_money'
    );
    await expect(service.resolveRailForCountry('GA')).resolves.toBe(
      'mobile_money'
    );
    await expect(service.resolveRailForCountry('TG')).resolves.toBe(
      'mobile_money'
    );
    await expect(service.resolveRailForCountry('bj')).resolves.toBe(
      'mobile_money'
    );
    await expect(service.resolveRailForCountry('CI')).resolves.toBe(
      'mobile_money'
    );
    await expect(service.resolveRailForCountry('CG')).resolves.toBe(
      'mobile_money'
    );

    expect(hasuraService.executeQuery).not.toHaveBeenCalled();
  });

  it('falls back to mobile money when Hasura rail lookup fails', async () => {
    const loggerError = jest
      .spyOn((service as any).logger, 'error')
      .mockImplementation();
    hasuraService.executeQuery.mockRejectedValueOnce(new Error('network down'));

    await expect(service.resolveRailForCountry('US')).resolves.toBe(
      'mobile_money'
    );
    expect(loggerError).toHaveBeenCalledWith(
      'Failed to resolve payment rail for US: network down'
    );
  });

  it('reads the user country from users.country without an address lookup', async () => {
    hasuraService.executeQuery.mockResolvedValueOnce({
      users_by_pk: { country: 'CA' },
    });

    await expect(service.getUserCountryCode('user-1')).resolves.toBe('CA');
    expect(hasuraService.executeQuery).toHaveBeenCalledTimes(1);
    expect(hasuraService.executeQuery).toHaveBeenCalledWith(
      expect.stringContaining('users_by_pk'),
      { userId: 'user-1' }
    );
  });

  it('falls back to address-derived country when users.country is null', async () => {
    hasuraService.executeQuery
      .mockResolvedValueOnce({ users_by_pk: { country: null } })
      .mockResolvedValueOnce({
        businesses: [],
        business_addresses: [],
        client_addresses: [{ address: { country: 'US' } }],
        agent_addresses: [],
      });

    await expect(service.getUserCountryCode('user-1')).resolves.toBe('US');
    expect(hasuraService.executeQuery).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('client_addresses'),
      { userId: 'user-1' }
    );
  });

  it('prefers the business location address in the user fallback', async () => {
    hasuraService.executeQuery
      .mockResolvedValueOnce({ users_by_pk: null })
      .mockResolvedValueOnce({
        businesses: [
          { business_locations: [{ address: { country: 'CA' } }] },
        ],
        business_addresses: [{ address: { country: 'CM' } }],
        client_addresses: [],
        agent_addresses: [],
      });

    await expect(service.getUserCountryCode('user-1')).resolves.toBe('CA');
  });

  it('returns null when the user has no country and no addresses', async () => {
    hasuraService.executeQuery
      .mockResolvedValueOnce({ users_by_pk: null })
      .mockResolvedValueOnce({
        businesses: [],
        business_addresses: [],
        client_addresses: [],
        agent_addresses: [],
      });

    await expect(service.getUserCountryCode('user-1')).resolves.toBeNull();
  });

  it('reads the business country from the owner users.country', async () => {
    hasuraService.executeQuery.mockResolvedValueOnce({
      businesses_by_pk: {
        user: { country: 'CM' },
        business_locations: [{ address: { country: 'US' } }],
      },
    });

    await expect(service.getBusinessCountryCode('biz-1')).resolves.toBe('CM');
  });

  it('falls back to the primary location address when the owner has no country', async () => {
    hasuraService.executeQuery.mockResolvedValueOnce({
      businesses_by_pk: {
        user: { country: null },
        business_locations: [{ address: { country: 'US' } }],
      },
    });

    await expect(service.getBusinessCountryCode('biz-1')).resolves.toBe('US');
  });

  it('resolves the Stripe rail from the fallback country for unbackfilled owners', async () => {
    hasuraService.executeQuery
      .mockResolvedValueOnce({
        businesses_by_pk: {
          user: { country: null },
          business_locations: [{ address: { country: 'US' } }],
        },
      })
      .mockResolvedValueOnce({
        supported_payment_systems: [{ id: 'stripe-us' }],
      });

    await expect(service.resolveRailForBusiness('biz-1')).resolves.toBe(
      'stripe'
    );
  });

  describe('resolveOrderRail (diaspora checkout)', () => {
    it('keeps the seller rail when the seller is already on Stripe', async () => {
      await expect(
        service.resolveOrderRail({ sellerCountry: 'CA', payerCountry: 'US' })
      ).resolves.toEqual({
        rail: 'stripe',
        source: 'seller',
        isDiaspora: false,
      });
    });

    it('puts a mobile-money merchant on Stripe for a payer billing from CA', async () => {
      await expect(
        service.resolveOrderRail({ sellerCountry: 'GA', payerCountry: 'CA' })
      ).resolves.toEqual({ rail: 'stripe', source: 'payer', isDiaspora: true });
    });

    it('stays on mobile money when both sides are mobile-money countries', async () => {
      await expect(
        service.resolveOrderRail({ sellerCountry: 'GA', payerCountry: 'CM' })
      ).resolves.toEqual({
        rail: 'mobile_money',
        source: 'seller',
        isDiaspora: false,
      });
      expect(hasuraService.executeQuery).not.toHaveBeenCalled();
    });

    it('stays on mobile money when the payer country is unknown', async () => {
      await expect(
        service.resolveOrderRail({ sellerCountry: 'CM', payerCountry: null })
      ).resolves.toEqual({
        rail: 'mobile_money',
        source: 'seller',
        isDiaspora: false,
      });
    });

    it('stays on mobile money when diaspora checkout is disabled', async () => {
      configService.get.mockImplementation((key: string) => {
        if (key === 'stripe') return { enabledCountries: ['US', 'CA', 'PH'] };
        if (key === 'diaspora') return { enabled: false, payerCountries: [] };
        return undefined;
      });

      await expect(
        service.resolveOrderRail({ sellerCountry: 'GA', payerCountry: 'CA' })
      ).resolves.toEqual({
        rail: 'mobile_money',
        source: 'seller',
        isDiaspora: false,
      });
    });

    it('honours an explicit payer country allowlist that excludes the payer', async () => {
      configService.get.mockImplementation((key: string) => {
        if (key === 'stripe') return { enabledCountries: ['US', 'CA', 'PH'] };
        if (key === 'diaspora') return { enabled: true, payerCountries: ['US'] };
        return undefined;
      });

      await expect(
        service.resolveOrderRail({ sellerCountry: 'GA', payerCountry: 'CA' })
      ).resolves.toEqual({
        rail: 'mobile_money',
        source: 'seller',
        isDiaspora: false,
      });
    });

    it('stays on mobile money when the payer country has no active Stripe row', async () => {
      hasuraService.executeQuery.mockResolvedValue({
        supported_payment_systems: [],
      });

      await expect(
        service.resolveOrderRail({ sellerCountry: 'GA', payerCountry: 'CA' })
      ).resolves.toEqual({
        rail: 'mobile_money',
        source: 'seller',
        isDiaspora: false,
      });
    });
  });

  describe('resolveTrustedPayerCountry', () => {
    it('refuses a local spoof when the profile country is a diaspora payer', async () => {
      await expect(
        service.resolveTrustedPayerCountry({
          profileCountry: 'CA',
          requestedCountry: 'GA',
        })
      ).resolves.toBe('CA');
    });

    it('lets a traveller upgrade from a local profile to a Stripe billing country', async () => {
      await expect(
        service.resolveTrustedPayerCountry({
          profileCountry: 'GA',
          requestedCountry: 'CA',
        })
      ).resolves.toBe('CA');
    });
  });

  describe('countrySupportsBoostPayments', () => {
    const systems = [
      { name: 'stripe', country: 'CA' },
      { name: ' Stripe ', country: ' us ' },
      { name: 'freemopay', country: 'CM' },
      { name: 'airtel', country: 'GA' },
      { name: 'fedapay', country: 'TG' },
      { name: 'stripe', country: 'PH' },
    ];

    it.each(['CA', ' ca ', 'US', 'CM', 'GA', 'PH'])(
      'allows boost payments in %s when the matching rail is active',
      (country) => {
        expect(service.countrySupportsBoostPayments(country, systems)).toBe(true);
      }
    );

    it.each(['TG', 'CD', 'DE', '', '   ', null, undefined])(
      'rejects boost payments in %s',
      (country) => {
        expect(service.countrySupportsBoostPayments(country, systems)).toBe(false);
      }
    );

    it('requires an active Mobile Money provider for CM and GA', () => {
      expect(
        service.countrySupportsBoostPayments('CM', [{ name: 'stripe', country: 'CM' }])
      ).toBe(false);
      expect(
        service.countrySupportsBoostPayments('GA', [{ name: '', country: 'GA' }])
      ).toBe(false);
    });

    it('requires Stripe to be both configured and present for a Stripe market', () => {
      expect(
        service.countrySupportsBoostPayments('CA', [{ name: 'freemopay', country: 'CA' }])
      ).toBe(false);
      expect(
        service.countrySupportsBoostPayments('FR', [{ name: 'stripe', country: 'FR' }])
      ).toBe(false);
    });
  });

  describe('hasActiveMobileMoney', () => {
    const systems = (names: string[]) => ({
      supported_payment_systems: names.map((name) => ({ name })),
    });

    it('fails closed for a blank country without querying Hasura', async () => {
      await expect(service.hasActiveMobileMoney(undefined)).resolves.toBe(false);
      await expect(service.hasActiveMobileMoney('  ')).resolves.toBe(false);
      expect(hasuraService.executeQuery).not.toHaveBeenCalled();
    });

    it('requires FreemoPay in Cameroon and FedaPay in Togo', async () => {
      hasuraService.executeQuery.mockResolvedValue(systems(['FreemoPay']));
      await expect(service.hasActiveMobileMoney(' cm ')).resolves.toBe(true);

      hasuraService.executeQuery.mockResolvedValue(systems(['orange']));
      await expect(service.hasActiveMobileMoney('CM')).resolves.toBe(false);

      hasuraService.executeQuery.mockResolvedValue(systems(['fedapay']));
      await expect(service.hasActiveMobileMoney('TG')).resolves.toBe(true);

      hasuraService.executeQuery.mockResolvedValue(systems(['freemopay']));
      await expect(service.hasActiveMobileMoney('TG')).resolves.toBe(false);
    });

    it('accepts a known Mobile Money provider in other markets', async () => {
      hasuraService.executeQuery.mockResolvedValue(systems(['mtn']));
      await expect(service.hasActiveMobileMoney('GA')).resolves.toBe(true);

      hasuraService.executeQuery.mockResolvedValue(systems(['cash']));
      await expect(service.hasActiveMobileMoney('GA')).resolves.toBe(false);
    });

    it('refuses doorstep Mobile Money when the country is on the Stripe rail', async () => {
      hasuraService.executeQuery.mockResolvedValue(systems(['stripe', 'mtn']));
      await expect(service.hasActiveMobileMoney('CA')).resolves.toBe(false);
    });

    it('fails closed when the Mobile Money lookup throws', async () => {
      const loggerError = jest
        .spyOn((service as any).logger, 'error')
        .mockImplementation();
      hasuraService.executeQuery.mockRejectedValue(new Error('hasura down'));

      await expect(service.hasActiveMobileMoney('CM')).resolves.toBe(false);
      expect(loggerError).toHaveBeenCalledWith(
        'Failed to check Mobile Money for CM: hasura down'
      );
    });
  });

  it('resolves Stripe rail via DB-driven country_onboarding_configs even when not in STRIPE_ENABLED_COUNTRIES env', async () => {
    const hasura = {
      executeQuery: jest.fn().mockResolvedValue({
        supported_payment_systems: [{ id: 'sps-gb' }],
      }),
    };
    const config = {
      get: jest.fn((key: string) =>
        key === 'stripe' ? { enabledCountries: ['CA', 'US'] } : undefined
      ),
    };
    const countryOnboarding = {
      getConfigForCountry: jest.fn().mockResolvedValue({
        countryCode: 'GB',
        paymentRail: 'stripe',
      }),
    };
    const svc = new PaymentRoutingService(
      hasura as any,
      config as any,
      countryOnboarding as any
    );
    await expect(svc.resolveRailForCountry('GB')).resolves.toBe('stripe');
  });
});

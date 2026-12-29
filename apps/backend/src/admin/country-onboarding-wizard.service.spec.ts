import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { PlatformPermissions } from '../rbac/platform-permissions';
import { CountryOnboardingWizardService } from './country-onboarding-wizard.service';
import type { OnboardCountryRequestDto } from './dto/country-onboarding-wizard.dto';

function makeSenegalInput(
  overrides: Partial<OnboardCountryRequestDto> = {}
): OnboardCountryRequestDto {
  return {
    dryRun: true,
    countryCode: 'SN',
    countryName: 'Senegal',
    existingPolicy: 'preserve',
    launchStatus: 'preview',
    currency: 'XOF',
    dialCode: '+221',
    defaultLanguage: 'fr',
    timezone: 'Africa/Dakar',
    marketRegion: 'africa',
    regions: ['Dakar', 'Thiès Region', 'Saint-Louis'],
    postalCodeRequired: false,
    commissions: { itemPercent: 7, restaurantPercent: 5 },
    serviceFee: 100,
    tax: { collectTax: false, ratePercent: 18 },
    delivery: {
      enabled: false,
      baseFee: 500,
      perKmFee: 100,
      maxDeliveryFee: 1000,
      fastDeliveryFee: 1500,
      failedDeliveryFee: 200,
    },
    cashOnPickup: { enabled: false, maxOrderAmount: null },
    mobileMoneyProvider: null,
    boostEnabled: true,
    ...overrides,
  };
}

function makeUkInput(
  overrides: Partial<OnboardCountryRequestDto> = {}
): OnboardCountryRequestDto {
  return {
    dryRun: true,
    countryCode: 'GB',
    countryName: 'United Kingdom',
    existingPolicy: 'preserve',
    launchStatus: 'live',
    currency: 'GBP',
    dialCode: '+44',
    defaultLanguage: 'en',
    timezone: 'Europe/London',
    marketRegion: 'other',
    regions: ['England', 'Scotland', 'Wales', 'Northern Ireland'],
    postalCodeRequired: true,
    commissions: { itemPercent: 12, restaurantPercent: 5 },
    serviceFee: 0.59,
    tax: { collectTax: true, ratePercent: 20 },
    delivery: {
      enabled: true,
      baseFee: 2,
      perKmFee: 0.5,
      maxDeliveryFee: 12,
      fastDeliveryFee: 4,
      failedDeliveryFee: 3,
    },
    cashOnPickup: { enabled: false, maxOrderAmount: null },
    mobileMoneyProvider: null,
    boostEnabled: true,
    ...overrides,
  };
}

describe('CountryOnboardingWizardService', () => {
  let dbQuery: jest.Mock;
  let txQuery: jest.Mock;
  let db: { query: jest.Mock; transaction: jest.Mock };
  let rbacService: { getEffectiveAccess: jest.Mock };
  let catalogCacheService: { del: jest.Mock };
  let publicCountryOnboardingService: { invalidateCache: jest.Mock };
  let service: CountryOnboardingWizardService;

  const mockEmptySnapshot = (mockFn: jest.Mock) => {
    mockFn.mockImplementation(async (sql: string) => {
      if (sql.includes('COUNT(*)::text AS cnt')) return [{ cnt: '0' }];
      if (sql.includes('AS exists')) return [{ exists: false }];
      if (sql.includes('RETURNING id')) return [{ id: 'run-uuid-1' }];
      if (sql.includes("email = 'hq@rendasua.com'")) return [{ id: 'hq-user-1' }];
      return [];
    });
  };

  beforeEach(() => {
    dbQuery = jest.fn();
    txQuery = jest.fn();
    mockEmptySnapshot(dbQuery);
    mockEmptySnapshot(txQuery);

    db = {
      query: dbQuery,
      transaction: jest.fn(async (fn) => fn(txQuery)),
    };
    rbacService = {
      getEffectiveAccess: jest.fn().mockResolvedValue({
        isSuperuser: true,
        permissions: [],
        roles: ['superuser'],
        scopes: {},
        grants: [],
      }),
    };
    catalogCacheService = { del: jest.fn().mockResolvedValue(undefined) };
    publicCountryOnboardingService = { invalidateCache: jest.fn() };

    service = new CountryOnboardingWizardService(
      db as any,
      rbacService as any,
      catalogCacheService as any,
      publicCountryOnboardingService as any
    );
  });

  describe('RBAC global access guard', () => {
    it('allows superusers', async () => {
      await expect(
        service.assertGlobalOnboardingAccess('super-1')
      ).resolves.toBeUndefined();
    });

    it('allows unscoped global admin with all three permissions', async () => {
      rbacService.getEffectiveAccess.mockResolvedValue({
        isSuperuser: false,
        permissions: [
          PlatformPermissions.CONFIG_COUNTRY_ONBOARDING,
          PlatformPermissions.CONFIG_APPLICATION,
          PlatformPermissions.FINANCIAL_COMMISSIONS,
        ],
        scopes: {
          [PlatformPermissions.CONFIG_COUNTRY_ONBOARDING]: { all: true },
          [PlatformPermissions.CONFIG_APPLICATION]: { all: true },
          [PlatformPermissions.FINANCIAL_COMMISSIONS]: { all: true },
        },
      });
      await expect(
        service.assertGlobalOnboardingAccess('admin-1')
      ).resolves.toBeUndefined();
    });

    it('rejects country-scoped admin', async () => {
      rbacService.getEffectiveAccess.mockResolvedValue({
        isSuperuser: false,
        permissions: [
          PlatformPermissions.CONFIG_COUNTRY_ONBOARDING,
          PlatformPermissions.CONFIG_APPLICATION,
          PlatformPermissions.FINANCIAL_COMMISSIONS,
        ],
        scopes: {
          [PlatformPermissions.CONFIG_COUNTRY_ONBOARDING]: {
            all: false,
            countries: ['CM'],
            states: [],
          },
          [PlatformPermissions.CONFIG_APPLICATION]: { all: true },
          [PlatformPermissions.FINANCIAL_COMMISSIONS]: { all: true },
        },
      });
      await expect(
        service.assertGlobalOnboardingAccess('country-admin-1')
      ).rejects.toThrow(ForbiddenException);
    });

    it('rejects admin missing financial.commissions permission', async () => {
      rbacService.getEffectiveAccess.mockResolvedValue({
        isSuperuser: false,
        permissions: [
          PlatformPermissions.CONFIG_COUNTRY_ONBOARDING,
          PlatformPermissions.CONFIG_APPLICATION,
        ],
        scopes: {
          [PlatformPermissions.CONFIG_COUNTRY_ONBOARDING]: { all: true },
          [PlatformPermissions.CONFIG_APPLICATION]: { all: true },
        },
      });
      await expect(
        service.assertGlobalOnboardingAccess('partial-admin')
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('dryRun preview', () => {
    it('auto-enables Cash at Pickup for non-Stripe countries (SN) even if cashOnPickup.enabled is false', async () => {
      const res = await service.onboardCountry(makeSenegalInput(), 'super-1');
      expect(res.dryRun).toBe(true);
      expect(res.paymentRail).toBe('cash_only');
      expect(res.cashAtPickupEnabled).toBe(true);
      expect(res.validationErrors).toEqual([]);
      expect(res.previewToken).toHaveLength(32);

      const masterRow = res.diffRows.find((r) => r.id === 'master');
      expect(masterRow?.value).toContain('verification_flow = national_id');
      expect(masterRow?.value).toContain('cash_at_pickup_enabled = true');
      expect(masterRow?.value).toContain('boost_enabled = false');

      const cashRow = res.diffRows.find((r) => r.id === 'cash');
      expect(cashRow?.value).toContain('"enabled":true');

      const cancelRow = res.diffRows.find((r) => r.id === 'cancel');
      expect(cancelRow?.value).toContain('= 30');
    });

    it('configures Stripe Connect rail for Stripe countries (GB) with cash off by default', async () => {
      const res = await service.onboardCountry(makeUkInput(), 'super-1');
      expect(res.dryRun).toBe(true);
      expect(res.paymentRail).toBe('stripe');
      expect(res.cashAtPickupEnabled).toBe(false);
      expect(res.validationErrors).toEqual([]);

      const stripeRow = res.diffRows.find((r) => r.id === 'stripe');
      expect(stripeRow?.table).toBe('supported_payment_systems');
      expect(stripeRow?.value).toContain('name = stripe; country = GB; active = true');

      const cancelRow = res.diffRows.find((r) => r.id === 'cancel');
      expect(cancelRow?.value).toContain('= 0');
    });

    it('preserves existing rows and reuses shared XOF grid for an existing country', async () => {
      dbQuery.mockImplementation(async (sql: string) => {
        if (sql.includes('FROM public.country_onboarding_configs')) {
          return [{ country_code: 'CI', default_currency: 'XOF', verification_flow: 'national_id', signup_enabled: true, launch_status: 'live' }];
        }
        if (sql.includes('FROM public.representative_commission_grids')) {
          return [{ id: 'grid-xof', currency: 'XOF', base_percent: 10, cap_percent: 10 }];
        }
        if (sql.includes('FROM public.application_configurations')) {
          return [{ config_key: 'item_commission_percentage', number_value: 7 }];
        }
        if (sql.includes('COUNT(*)::text AS cnt')) return [{ cnt: '6' }];
        if (sql.includes('AS exists')) return [{ exists: true }];
        return [];
      });

      const res = await service.onboardCountry(
        makeSenegalInput({ countryCode: 'CI', countryName: "Côte d'Ivoire" }),
        'super-1'
      );
      expect(res.diffRows.find((r) => r.id === 'grid')?.action).toBe('Reuse shared');
      expect(res.diffRows.find((r) => r.id === 'item')?.action).toBe('Unchanged');
      expect(res.diffRows.find((r) => r.id === 'master')?.action).toBe('Keep existing');

      // Attempting to change currency on a country with existing users/orders fails validation
      const badCur = await service.onboardCountry(
        makeSenegalInput({ countryCode: 'CI', countryName: "Côte d'Ivoire", currency: 'KES' }),
        'super-1'
      );
      expect(badCur.validationErrors.some((e) => e.includes('Cannot change currency'))).toBe(true);
    });
  });

  describe('supported_country_states schema regression', () => {
    // Columns in the production table. state_code was dropped by migration
    // 1760277027624, together with UNIQUE (country_code, state_code).
    const columns = new Set([
      'id', 'country_code', 'country_name', 'state_name', 'currency_code',
      'service_status', 'delivery_enabled', 'launch_date', 'created_at',
      'updated_at', 'created_by', 'updated_by', 'state_key',
    ]);
    const existingRegion = {
      id: 'region-1',
      state_name: 'Dakar',
      currency_code: 'XOF',
      service_status: 'inactive',
      delivery_enabled: false,
    };

    const installSchemaMock = (mockFn: jest.Mock) => {
      const fallback = mockFn.getMockImplementation()!;
      mockFn.mockImplementation(async (sql: string, params?: unknown[]) => {
        if (sql.includes('public.supported_country_states')) {
          if (/\bstate_code\b/.test(sql)) {
            throw new Error('column "state_code" does not exist');
          }
          if (/ON CONFLICT/i.test(sql)) {
            throw new Error('no unique or exclusion constraint matching the ON CONFLICT specification');
          }
          const referenced = Array.from(sql.matchAll(/\$(\d+)/g), (m) => Number(m[1]));
          expect(Array.from(new Set(referenced)).sort((x, y) => x - y)).toEqual(
            (params ?? []).map((_, i) => i + 1)
          );
          if (sql.trim().startsWith('SELECT')) {
            const selected = sql.match(/SELECT([\s\S]*?)FROM/)![1].split(',').map((c) => c.trim());
            for (const c of selected) expect(columns.has(c)).toBe(true);
            return [existingRegion];
          }
          if (sql.includes('UPDATE public.supported_country_states')) {
            return params?.[2] === existingRegion.state_name ? [{ region_id: existingRegion.id }] : [];
          }
          const inserted = sql.match(/INSERT INTO public\.supported_country_states\s*\(([\s\S]*?)\)/)![1]
            .split(',').map((c) => c.trim());
          for (const c of inserted) {
            expect(columns.has(c)).toBe(true);
            expect(c).not.toBe('state_key');
          }
          return [];
        }
        return fallback(sql, params);
      });
    };

    it('previews an existing country using state_name without writing', async () => {
      installSchemaMock(dbQuery);
      const res = await service.onboardCountry(
        makeSenegalInput({ regions: ['Dakar'] }),
        'super-1'
      );
      expect(res.dryRun).toBe(true);
      expect(res.diffRows.find((r) => r.id === 'regions')).toMatchObject({
        action: 'Keep existing',
        before: '1 existing regions',
      });
      expect(db.transaction).not.toHaveBeenCalled();
    });

    it.each(['preserve', 'update'] as const)(
      'commits regions by state_name with the %s policy',
      async (existingPolicy) => {
        installSchemaMock(dbQuery);
        installSchemaMock(txQuery);
        const region = 'A'.repeat(75);
        const input = makeSenegalInput({
          existingPolicy,
          launchStatus: 'live',
          regions: ['Dakar', region],
        });
        const preview = await service.onboardCountry(input, '');
        const commit = await service.onboardCountry(
          { ...input, dryRun: false, previewToken: preview.previewToken },
          '',
          'schema-' + existingPolicy
        );
        expect(commit.dryRun).toBe(false);

        const regionCalls = txQuery.mock.calls.filter(([sql]) =>
          String(sql).includes('public.supported_country_states')
        );
        const updates = regionCalls.filter(([sql]) => String(sql).includes('UPDATE public.'));
        const inserts = regionCalls.filter(([sql]) => String(sql).includes('INSERT INTO public.'));
        expect(updates).toHaveLength(existingPolicy === 'update' ? 2 : 0);
        expect(inserts.map(([, params]) => params[2])).toEqual(
          existingPolicy === 'update' ? [region] : ['Dakar', region]
        );
        for (const [sql, params] of inserts) {
          expect(sql).toContain('WHERE NOT EXISTS');
          expect(sql).toContain('LOWER(TRIM(state_name)) = LOWER(TRIM($3::text))');
          expect(params).toEqual(['SN', 'Senegal', params[2], 'XOF', 'active', false, true, null]);
        }
      }
    );
  });

  describe('commit, idempotency, and cache invalidation', () => {
    it('requires Idempotency-Key and previewToken when dryRun is false', async () => {
      await expect(
        service.onboardCountry(makeSenegalInput({ dryRun: false }), 'super-1')
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.onboardCountry(makeSenegalInput({ dryRun: false }), 'super-1', 'key-1')
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects stale previewToken with ConflictException', async () => {
      await expect(
        service.onboardCountry(
          makeSenegalInput({ dryRun: false, previewToken: 'stale-token' }),
          'super-1',
          'key-2'
        )
      ).rejects.toThrow(ConflictException);
    });

    it('commits atomically with advisory lock, writes audit row, and invalidates caches', async () => {
      const preview = await service.onboardCountry(makeSenegalInput(), 'super-1');
      const commit = await service.onboardCountry(
        makeSenegalInput({ dryRun: false, previewToken: preview.previewToken }),
        'super-1',
        'idem-sn-1'
      );

      expect(commit.dryRun).toBe(false);
      expect(commit.replayed).toBe(false);
      expect(commit.runId).toBe('run-uuid-1');
      expect(db.transaction).toHaveBeenCalledTimes(1);
      expect(txQuery).toHaveBeenCalledWith(
        expect.stringContaining('pg_advisory_xact_lock'),
        ['SN']
      );
      expect(txQuery).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO public.country_onboarding_runs'),
        expect.any(Array)
      );
      expect(publicCountryOnboardingService.invalidateCache).toHaveBeenCalledTimes(1);
      expect(catalogCacheService.del).toHaveBeenCalledWith('supported-countries');
    });

    it('replays previous committed run on duplicate Idempotency-Key without re-writing', async () => {
      txQuery.mockImplementation(async (sql: string) => {
        if (sql.includes('FROM public.country_onboarding_runs')) {
          return [{
            id: 'existing-run-99',
            launch_status: 'preview',
            rows_summary: [{ id: 'master', table: 'country_onboarding_configs', group: 'country', count: 1, value: 'v', action: 'Create' }],
          }];
        }
        return [];
      });

      const replay = await service.onboardCountry(
        makeSenegalInput({ dryRun: false, previewToken: 'any-token' }),
        'super-1',
        'idem-sn-1'
      );
      expect(replay.replayed).toBe(true);
      expect(replay.runId).toBe('existing-run-99');
    });
  });

  describe('lifecycle actions (launch, pause, rollback)', () => {
    it('launches a Stripe preview country and activates Stripe payment system', async () => {
      txQuery.mockImplementation(async (sql: string) => {
        if (sql.includes('FROM public.country_onboarding_configs')) {
          return [{ country_code: 'GB', payment_rail: 'stripe', launch_status: 'preview', signup_enabled: false }];
        }
        if (sql.includes('RETURNING id')) return [{ id: 'launch-run-1' }];
        return [];
      });

      const res = await service.launchCountry('GB', 'super-1', 'launch-gb-1');
      expect(res).toEqual({ countryCode: 'GB', launchStatus: 'live', runId: 'launch-run-1' });
      expect(txQuery).toHaveBeenCalledWith(
        expect.stringContaining("VALUES ('stripe', $1, true)"),
        ['GB']
      );
      expect(publicCountryOnboardingService.invalidateCache).toHaveBeenCalled();
    });

    it('pauses a live country without deleting data', async () => {
      txQuery.mockImplementation(async (sql: string) => {
        if (sql.includes('FROM public.country_onboarding_configs')) {
          return [{ country_code: 'SN', payment_rail: 'cash_only', launch_status: 'live', signup_enabled: true }];
        }
        if (sql.includes('RETURNING id')) return [{ id: 'pause-run-1' }];
        return [];
      });

      const res = await service.pauseCountry('SN', 'super-1', 'pause-sn-1');
      expect(res.launchStatus).toBe('paused');
      expect(txQuery).toHaveBeenCalledWith(
        expect.stringContaining("launch_status = 'paused'"),
        ['SN']
      );
    });

    it('refuses rollback on a live country', async () => {
      txQuery.mockImplementation(async (sql: string) => {
        if (sql.includes('FROM public.country_onboarding_configs')) {
          return [{ country_code: 'SN', launch_status: 'live' }];
        }
        return [];
      });

      await expect(
        service.rollbackPreviewCountry('SN', 'super-1')
      ).rejects.toThrow(ConflictException);
    });
  });
});

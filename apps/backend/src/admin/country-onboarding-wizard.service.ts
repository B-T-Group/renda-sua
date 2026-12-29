import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  Optional,
} from '@nestjs/common';
import { PaymentMethodFeeConfigService } from '../payment-method-fees/payment-method-fee-config.service';
import { createHash } from 'crypto';
import { CatalogCacheService } from '../catalog-cache/catalog-cache.service';
import { SUPPORTED_COUNTRIES_CACHE_KEY } from '../catalog-cache/catalog-cache-keys';
import { DatabaseQuery, DatabaseService } from '../database/database.service';
import {
  CountryOnboardingService as PublicCountryOnboardingService,
  STRIPE_CONNECT_COUNTRIES,
  SUPPORTED_ONBOARDING_CURRENCIES,
  ZERO_DECIMAL_CURRENCIES,
} from '../locations/country-onboarding.service';
import { PlatformPermissions } from '../rbac/platform-permissions';
import { RbacService } from '../rbac/rbac.service';
import {
  AdminCountrySummaryDto,
  CountryOnboardingDiffAction,
  CountryOnboardingDiffRow,
  CountryOnboardingReadinessCheck,
  CountryOnboardingRunSummaryDto,
  OnboardCountryRequestDto,
  OnboardCountryResponseDto,
} from './dto/country-onboarding-wizard.dto';

const DEFAULT_TIME_SLOTS = [
  {
    slot_name: 'Morning',
    slot_type: 'standard',
    start_time: '08:00:00',
    end_time: '12:00:00',
    max_orders_per_slot: 10,
    display_order: 1,
  },
  {
    slot_name: 'Afternoon',
    slot_type: 'standard',
    start_time: '12:00:00',
    end_time: '16:00:00',
    max_orders_per_slot: 10,
    display_order: 2,
  },
  {
    slot_name: 'Evening',
    slot_type: 'standard',
    start_time: '16:00:00',
    end_time: '20:00:00',
    max_orders_per_slot: 10,
    display_order: 3,
  },
  {
    slot_name: 'Fast Morning',
    slot_type: 'fast',
    start_time: '09:00:00',
    end_time: '12:00:00',
    max_orders_per_slot: 5,
    display_order: 4,
  },
  {
    slot_name: 'Fast Afternoon',
    slot_type: 'fast',
    start_time: '13:00:00',
    end_time: '16:00:00',
    max_orders_per_slot: 5,
    display_order: 5,
  },
  {
    slot_name: 'Fast Evening',
    slot_type: 'fast',
    start_time: '17:00:00',
    end_time: '20:00:00',
    max_orders_per_slot: 5,
    display_order: 6,
  },
] as const;

const DEFAULT_FAST_DELIVERY_HOURS = {
  monday: { start: '08:00', end: '20:00', enabled: true },
  tuesday: { start: '08:00', end: '20:00', enabled: true },
  wednesday: { start: '08:00', end: '20:00', enabled: true },
  thursday: { start: '08:00', end: '20:00', enabled: true },
  friday: { start: '08:00', end: '20:00', enabled: true },
  saturday: { start: '08:00', end: '20:00', enabled: true },
  sunday: { start: '08:00', end: '20:00', enabled: false },
};

const AGENT_DELIVERY_COMMISSION_KEYS = [
  'verified_agent_base_delivery_commission',
  'unverified_agent_base_delivery_commission',
  'verified_agent_per_km_delivery_commission',
  'unverified_agent_per_km_delivery_commission',
] as const;

interface ExistingCountrySnapshot {
  master: Record<string, any> | null;
  regions: Array<Record<string, any>>;
  appConfigs: Record<string, Record<string, any>>;
  deliveryConfigs: Record<string, Record<string, any>>;
  timeSlotsCount: number;
  paymentSystems: Array<Record<string, any>>;
  openCommissionGrid: Record<string, any> | null;
  hqAccount: Record<string, any> | null;
  hasOrdersOrWallets: boolean;
}

interface SupportedCountryStateUpsert {
  countryCode: string;
  countryName: string;
  region: string;
  currency: string;
  serviceStatus: string;
  deliveryEnabled: boolean;
  isLive: boolean;
  actorUserId: string | null;
  overwrite: boolean;
}

@Injectable()
export class CountryOnboardingWizardService {
  private readonly logger = new Logger(CountryOnboardingWizardService.name);

  constructor(
    private readonly db: DatabaseService,
    private readonly rbacService: RbacService,
    private readonly catalogCacheService: CatalogCacheService,
    private readonly publicCountryOnboardingService: PublicCountryOnboardingService,
    @Optional()
    private readonly paymentMethodFeeConfigService?: PaymentMethodFeeConfigService
  ) {}

  /**
   * Country onboarding creates global market configuration and financial rules.
   * Require superuser OR unscoped global grants on all three permissions:
   * config.country_onboarding, config.application, and financial.commissions.
   * Country-scoped admins are rejected.
   */
  async assertGlobalOnboardingAccess(userId: string): Promise<void> {
    if (!userId) {
      throw new ForbiddenException('Authenticated admin user is required');
    }
    const access = await this.rbacService.getEffectiveAccess(userId);
    if (access.isSuperuser) return;

    const required = [
      PlatformPermissions.CONFIG_COUNTRY_ONBOARDING,
      PlatformPermissions.CONFIG_APPLICATION,
      PlatformPermissions.FINANCIAL_COMMISSIONS,
    ];
    for (const perm of required) {
      if (!access.permissions.includes(perm)) {
        throw new ForbiddenException(
          `Missing required permission for country onboarding: ${perm}`
        );
      }
      const scope = access.scopes[perm];
      if (!scope || !scope.all) {
        throw new ForbiddenException(
          'Country-scoped admins cannot onboard or manage global country lifecycle'
        );
      }
    }
  }

  async listCountries(): Promise<AdminCountrySummaryDto[]> {
    const [configs, stateCounts, recentRuns, feeSummaryMap, commissionRows] = await Promise.all([
      this.db.query<Record<string, any>>(
        `SELECT * FROM public.country_onboarding_configs ORDER BY country_code ASC`
      ),
      this.db.query<{
        country_code: string;
        total: string;
        active: string;
      }>(
        `SELECT TRIM(country_code) AS country_code,
                COUNT(*)::text AS total,
                COUNT(*) FILTER (WHERE service_status = 'active')::text AS active
         FROM public.supported_country_states
         GROUP BY TRIM(country_code)`
      ),
      this.db.query<Record<string, any>>(
        `SELECT DISTINCT ON (TRIM(country_code))
                id, TRIM(country_code) AS country_code, action, status,
                existing_policy, launch_status, actor_user_id, created_at
         FROM public.country_onboarding_runs
         ORDER BY TRIM(country_code), created_at DESC`
      ).catch(() => [] as Array<Record<string, any>>),
      this.paymentMethodFeeConfigService
        ? this.paymentMethodFeeConfigService.listFeeSummariesByCountry()
        : Promise.resolve(new Map()),
      this.db
        .query<{ country_code: string; number_value: string | number }>(
          `SELECT TRIM(country_code) AS country_code, number_value
           FROM public.application_configurations
           WHERE config_key = 'rendasua_item_commission_percentage'
             AND country_code IS NOT NULL`
        )
        .catch(() => [] as Array<{ country_code: string; number_value: string | number }>),
    ]);

    const commissionBpsMap = new Map(
      commissionRows.map((r) => [
        String(r.country_code).trim().toUpperCase(),
        Math.round(Number(r.number_value ?? 0) * 100),
      ])
    );

    const stateMap = new Map(
      stateCounts.map((r) => [
        r.country_code.toUpperCase(),
        { total: Number(r.total), active: Number(r.active) },
      ])
    );
    const runMap = new Map(
      recentRuns.map((r) => [
        String(r.country_code).trim().toUpperCase(),
        this.mapRunRow(r),
      ])
    );

    return configs.map((row) => {
      const code = String(row.country_code).trim().toUpperCase();
      const counts = stateMap.get(code) ?? { total: 0, active: 0 };
      const isStripe =
        row.payment_rail === 'stripe' ||
        row.verification_flow === 'stripe_connect';
      return {
        countryCode: code,
        countryName: row.country_name || code,
        defaultCurrency: String(row.default_currency || 'XAF').toUpperCase(),
        dialCode: row.dial_code ?? null,
        defaultLanguage: row.default_language === 'fr' ? 'fr' : 'en',
        timezone: row.timezone || 'UTC',
        marketRegion: row.market_region === 'africa' ? 'africa' : 'other',
        paymentRail:
          row.payment_rail === 'stripe' ||
          row.payment_rail === 'mobile_money' ||
          row.payment_rail === 'cash_only'
            ? row.payment_rail
            : isStripe
              ? 'stripe'
              : 'cash_only',
        verificationFlow:
          row.verification_flow === 'stripe_connect'
            ? 'stripe_connect'
            : 'national_id',
        launchStatus:
          row.launch_status === 'preview' ||
          row.launch_status === 'live' ||
          row.launch_status === 'paused'
            ? row.launch_status
            : row.signup_enabled
              ? 'live'
              : 'paused',
        signupEnabled: Boolean(row.signup_enabled),
        postalCodeRequired: Boolean(row.postal_code_required),
        boostEnabled: Boolean(row.boost_enabled),
        cashAtPickupEnabled:
          row.cash_at_pickup_enabled != null
            ? Boolean(row.cash_at_pickup_enabled)
            : !isStripe,
        maxCashOrderAmount:
          row.max_cash_order_amount != null
            ? Number(row.max_cash_order_amount)
            : null,
        regionsCount: counts.total,
        activeRegionsCount: counts.active,
        latestRun: runMap.get(code) ?? null,
        defaultItemCommissionBps:
          commissionBpsMap.get(code) ??
          (row.market_region === 'africa' ? 700 : 1200),
        paymentMethodFees: feeSummaryMap.get(code) ?? [],
      };
    });
  }

  async onboardCountry(
    rawInput: OnboardCountryRequestDto,
    actorUserId: string,
    idempotencyKey?: string
  ): Promise<OnboardCountryResponseDto> {
    const input = this.normalizeInput(rawInput);
    const dryRun = input.dryRun !== false;
    const isStripe = STRIPE_CONNECT_COUNTRIES.has(input.countryCode);
    const cashAtPickupEnabled = !isStripe ? true : Boolean(input.cashOnPickup.enabled);
    const paymentRail: 'stripe' | 'mobile_money' | 'cash_only' = isStripe
      ? 'stripe'
      : 'cash_only';

    if (!dryRun) {
      if (!idempotencyKey?.trim()) {
        throw new BadRequestException(
          'Idempotency-Key header is required when dryRun is false'
        );
      }
      if (!input.previewToken?.trim()) {
        throw new BadRequestException(
          'previewToken from a dry-run preview is required when dryRun is false'
        );
      }
    }

    if (dryRun) {
      const snapshot = await this.loadSnapshot(
        (text, params) => this.db.query(text, params),
        input.countryCode,
        input.currency
      );
      return this.buildPreviewResponse(
        input,
        snapshot,
        isStripe,
        paymentRail,
        cashAtPickupEnabled,
        true
      );
    }

    const trimmedKey = idempotencyKey!.trim();
    const result = await this.db.transaction(async (query) => {
      // Serialize concurrent onboarding attempts for the same country
      await query(
        `SELECT pg_advisory_xact_lock(hashtext('country_onboarding:' || $1))`,
        [input.countryCode]
      );

      // Idempotency replay check
      const existingRuns = await query<Record<string, any>>(
        `SELECT * FROM public.country_onboarding_runs
         WHERE TRIM(country_code) = $1 AND idempotency_key = $2
         LIMIT 1`,
        [input.countryCode, trimmedKey]
      );
      if (existingRuns.length > 0) {
        const prev = existingRuns[0];
        const prevRows = (prev.rows_summary ?? []) as CountryOnboardingDiffRow[];
        return {
          dryRun: false,
          replayed: true,
          countryCode: input.countryCode,
          countryName: input.countryName,
          paymentRail,
          cashAtPickupEnabled,
          launchStatus: prev.launch_status,
          previewToken: input.previewToken!,
          validationErrors: [],
          diffRows: prevRows,
          counts: this.countDiffActions(prevRows),
          readinessChecks: [],
          runId: prev.id,
        } as OnboardCountryResponseDto;
      }

      const snapshot = await this.loadSnapshot(
        query,
        input.countryCode,
        input.currency
      );
      const preview = this.buildPreviewResponse(
        input,
        snapshot,
        isStripe,
        paymentRail,
        cashAtPickupEnabled,
        false
      );

      if (preview.validationErrors.length > 0) {
        throw new BadRequestException(preview.validationErrors.join(' '));
      }
      if (preview.previewToken !== input.previewToken) {
        throw new ConflictException(
          'Country configuration changed since preview. Run dryRun again to refresh the previewToken.'
        );
      }

      await this.applyUpserts(
        query,
        input,
        snapshot,
        isStripe,
        paymentRail,
        cashAtPickupEnabled,
        actorUserId
      );

      const afterSnapshot = await this.loadSnapshot(
        query,
        input.countryCode,
        input.currency
      );

      const insertedRuns = await query<{ id: string }>(
        `INSERT INTO public.country_onboarding_runs (
          country_code, action, idempotency_key, actor_user_id, status,
          existing_policy, launch_status, request_payload, before_snapshot,
          after_snapshot, rows_summary
        ) VALUES ($1, 'onboard', $2, $3, 'committed', $4, $5, $6::jsonb, $7::jsonb, $8::jsonb, $9::jsonb)
        RETURNING id`,
        [
          input.countryCode,
          trimmedKey,
          actorUserId || null,
          input.existingPolicy,
          input.launchStatus,
          JSON.stringify(input),
          JSON.stringify(snapshot),
          JSON.stringify(afterSnapshot),
          JSON.stringify(preview.diffRows),
        ]
      );

      return {
        ...preview,
        dryRun: false,
        replayed: false,
        runId: insertedRuns[0]?.id,
      };
    });

    await this.invalidateCountryCaches();
    return result;
  }

  async launchCountry(
    countryCode: string,
    actorUserId: string,
    idempotencyKey?: string
  ): Promise<{ countryCode: string; launchStatus: 'live'; runId: string }> {
    const code = this.requireCountryCode(countryCode);
    const key = idempotencyKey?.trim() || `launch:${code}:${Date.now()}`;

    const runId = await this.db.transaction(async (query) => {
      await query(
        `SELECT pg_advisory_xact_lock(hashtext('country_onboarding:' || $1))`,
        [code]
      );

      const existing = await query<Record<string, any>>(
        `SELECT * FROM public.country_onboarding_configs WHERE TRIM(country_code) = $1 LIMIT 1`,
        [code]
      );
      if (existing.length === 0) {
        throw new BadRequestException(`Country ${code} is not onboarded yet`);
      }

      const master = existing[0];
      await query(
        `UPDATE public.country_onboarding_configs
         SET signup_enabled = true,
             launch_status = 'live',
             updated_at = NOW()
         WHERE TRIM(country_code) = $1`,
        [code]
      );

      await query(
        `UPDATE public.supported_country_states
         SET service_status = 'active',
             launch_date = COALESCE(launch_date, CURRENT_DATE),
             updated_at = NOW()
         WHERE TRIM(country_code) = $1`,
        [code]
      );

      if (
        master.payment_rail === 'stripe' ||
        STRIPE_CONNECT_COUNTRIES.has(code)
      ) {
        await query(
          `INSERT INTO public.supported_payment_systems (name, country, active)
           VALUES ('stripe', $1, true)
           ON CONFLICT (name, country) DO UPDATE SET active = true, updated_at = NOW()`,
          [code]
        );
      }

      const runs = await query<{ id: string }>(
        `INSERT INTO public.country_onboarding_runs (
          country_code, action, idempotency_key, actor_user_id, status,
          existing_policy, launch_status, request_payload, before_snapshot, after_snapshot
        ) VALUES ($1, 'launch', $2, $3, 'committed', 'update', 'live', '{}'::jsonb, $4::jsonb, $5::jsonb)
        RETURNING id`,
        [
          code,
          key,
          actorUserId || null,
          JSON.stringify({ launchStatus: master.launch_status, signupEnabled: master.signup_enabled }),
          JSON.stringify({ launchStatus: 'live', signupEnabled: true }),
        ]
      );
      return runs[0]?.id ?? '';
    });

    await this.invalidateCountryCaches();
    return { countryCode: code, launchStatus: 'live', runId };
  }

  async pauseCountry(
    countryCode: string,
    actorUserId: string,
    idempotencyKey?: string
  ): Promise<{ countryCode: string; launchStatus: 'paused'; runId: string }> {
    const code = this.requireCountryCode(countryCode);
    const key = idempotencyKey?.trim() || `pause:${code}:${Date.now()}`;

    const runId = await this.db.transaction(async (query) => {
      await query(
        `SELECT pg_advisory_xact_lock(hashtext('country_onboarding:' || $1))`,
        [code]
      );

      const existing = await query<Record<string, any>>(
        `SELECT * FROM public.country_onboarding_configs WHERE TRIM(country_code) = $1 LIMIT 1`,
        [code]
      );
      if (existing.length === 0) {
        throw new BadRequestException(`Country ${code} is not onboarded yet`);
      }

      const master = existing[0];
      await query(
        `UPDATE public.country_onboarding_configs
         SET signup_enabled = false,
             launch_status = 'paused',
             updated_at = NOW()
         WHERE TRIM(country_code) = $1`,
        [code]
      );

      await query(
        `UPDATE public.supported_country_states
         SET service_status = 'inactive',
             updated_at = NOW()
         WHERE TRIM(country_code) = $1`,
        [code]
      );

      const runs = await query<{ id: string }>(
        `INSERT INTO public.country_onboarding_runs (
          country_code, action, idempotency_key, actor_user_id, status,
          existing_policy, launch_status, request_payload, before_snapshot, after_snapshot
        ) VALUES ($1, 'pause', $2, $3, 'committed', 'update', 'paused', '{}'::jsonb, $4::jsonb, $5::jsonb)
        RETURNING id`,
        [
          code,
          key,
          actorUserId || null,
          JSON.stringify({ launchStatus: master.launch_status, signupEnabled: master.signup_enabled }),
          JSON.stringify({ launchStatus: 'paused', signupEnabled: false }),
        ]
      );
      return runs[0]?.id ?? '';
    });

    await this.invalidateCountryCaches();
    return { countryCode: code, launchStatus: 'paused', runId };
  }

  async rollbackPreviewCountry(
    countryCode: string,
    actorUserId: string,
    idempotencyKey?: string
  ): Promise<{ countryCode: string; rolledBackRunId: string }> {
    const code = this.requireCountryCode(countryCode);
    const key = idempotencyKey?.trim() || `rollback:${code}:${Date.now()}`;

    const rolledBackRunId = await this.db.transaction(async (query) => {
      await query(
        `SELECT pg_advisory_xact_lock(hashtext('country_onboarding:' || $1))`,
        [code]
      );

      const masterRows = await query<Record<string, any>>(
        `SELECT * FROM public.country_onboarding_configs WHERE TRIM(country_code) = $1 LIMIT 1`,
        [code]
      );
      if (masterRows.length === 0) {
        throw new BadRequestException(`Country ${code} does not exist`);
      }
      if (masterRows[0].launch_status !== 'preview') {
        throw new ConflictException(
          'Only preview countries can be rolled back. Use pause for live countries.'
        );
      }

      const usage = await this.hasCountryUsersOrOrders(query, code);
      if (usage) {
        throw new ConflictException(
          'Cannot roll back a country that already has users or orders. Pause it instead.'
        );
      }

      const latestRuns = await query<Record<string, any>>(
        `SELECT * FROM public.country_onboarding_runs
         WHERE TRIM(country_code) = $1 AND action = 'onboard' AND status = 'committed'
         ORDER BY created_at DESC LIMIT 1`,
        [code]
      );
      if (latestRuns.length === 0) {
        throw new BadRequestException(
          `No committed onboarding run found for ${code}`
        );
      }

      const run = latestRuns[0];
      const before = (run.before_snapshot ?? {}) as ExistingCountrySnapshot;

      // Only remove newly created preview rows if the country did not exist before
      if (!before.master) {
        await query(
          `DELETE FROM public.delivery_time_slots WHERE TRIM(country_code) = $1`,
          [code]
        );
        await query(
          `DELETE FROM public.country_delivery_configs WHERE TRIM(country_code) = $1`,
          [code]
        );
        await query(
          `DELETE FROM public.application_configurations WHERE TRIM(country_code) = $1`,
          [code]
        );
        await query(
          `DELETE FROM public.supported_payment_systems WHERE TRIM(country) = $1`,
          [code]
        );
        await query(
          `DELETE FROM public.supported_country_states WHERE TRIM(country_code) = $1`,
          [code]
        );
        await query(
          `DELETE FROM public.country_onboarding_configs WHERE TRIM(country_code) = $1`,
          [code]
        );
      } else {
        // Country existed before: pause/hide rather than deleting pre-existing data
        await query(
          `UPDATE public.country_onboarding_configs
           SET signup_enabled = false, launch_status = 'paused', updated_at = NOW()
           WHERE TRIM(country_code) = $1`,
          [code]
        );
      }

      await query(
        `UPDATE public.country_onboarding_runs SET status = 'rolled_back' WHERE id = $1`,
        [run.id]
      );

      await query(
        `INSERT INTO public.country_onboarding_runs (
          country_code, action, idempotency_key, actor_user_id, status,
          existing_policy, launch_status, request_payload, before_snapshot, after_snapshot
        ) VALUES ($1, 'rollback', $2, $3, 'committed', 'preserve', 'paused', $4::jsonb, $5::jsonb, '{}'::jsonb)`,
        [
          code,
          key,
          actorUserId || null,
          JSON.stringify({ rolledBackRunId: run.id }),
          JSON.stringify(before),
        ]
      );

      return String(run.id);
    });

    await this.invalidateCountryCaches();
    return { countryCode: code, rolledBackRunId };
  }

  private normalizeInput(raw: OnboardCountryRequestDto): Required<
    Pick<
      OnboardCountryRequestDto,
      | 'dryRun'
      | 'countryCode'
      | 'countryName'
      | 'countryAliases'
      | 'existingPolicy'
      | 'launchStatus'
      | 'currency'
      | 'dialCode'
      | 'defaultLanguage'
      | 'timezone'
      | 'marketRegion'
      | 'regions'
      | 'postalCodeRequired'
      | 'commissions'
      | 'serviceFee'
      | 'tax'
      | 'delivery'
      | 'cashOnPickup'
      | 'mobileMoneyProvider'
      | 'boostEnabled'
    >
  > & { previewToken?: string } {
    const regions = Array.from(
      new Set(
        (raw.regions || [])
          .map((r) => String(r ?? '').trim())
          .filter(Boolean)
      )
    );
    const code = String(raw.countryCode || '').trim().toUpperCase();
    const name = String(raw.countryName || '').trim();
    const aliases = Array.from(
      new Set(
        [name.toUpperCase(), ...(raw.countryAliases || []).map((a) => String(a).trim().toUpperCase())]
          .filter(Boolean)
      )
    );
    return {
      dryRun: raw.dryRun !== false,
      countryCode: code,
      countryName: name,
      countryAliases: aliases,
      existingPolicy: raw.existingPolicy === 'update' ? 'update' : 'preserve',
      launchStatus: raw.launchStatus === 'live' ? 'live' : 'preview',
      currency: String(raw.currency || '').trim().toUpperCase(),
      dialCode: String(raw.dialCode || '').trim(),
      defaultLanguage: raw.defaultLanguage === 'fr' ? 'fr' : 'en',
      timezone: String(raw.timezone || '').trim(),
      marketRegion: raw.marketRegion === 'africa' ? 'africa' : 'other',
      regions,
      postalCodeRequired: Boolean(raw.postalCodeRequired),
      commissions: {
        itemPercent: Number(raw.commissions?.itemPercent ?? 0),
        restaurantPercent: Number(raw.commissions?.restaurantPercent ?? 5),
      },
      serviceFee: Number(raw.serviceFee ?? 0),
      tax: {
        collectTax: Boolean(raw.tax?.collectTax),
        ratePercent: Number(raw.tax?.ratePercent ?? 0),
      },
      delivery: {
        enabled: Boolean(raw.delivery?.enabled),
        baseFee: Number(raw.delivery?.baseFee ?? 0),
        perKmFee: Number(raw.delivery?.perKmFee ?? 0),
        maxDeliveryFee: Number(raw.delivery?.maxDeliveryFee ?? 0),
        fastDeliveryFee: Number(raw.delivery?.fastDeliveryFee ?? 0),
        failedDeliveryFee: Number(raw.delivery?.failedDeliveryFee ?? 0),
        freeDeliveryCommissionThreshold:
          raw.delivery?.freeDeliveryCommissionThreshold != null
            ? Number(raw.delivery.freeDeliveryCommissionThreshold)
            : undefined,
        availabilityRadiusKm:
          raw.delivery?.availabilityRadiusKm != null
            ? Number(raw.delivery.availabilityRadiusKm)
            : 5,
        fastDeliverySlaHours:
          raw.delivery?.fastDeliverySlaHours != null
            ? Number(raw.delivery.fastDeliverySlaHours)
            : 4,
      },
      cashOnPickup: {
        enabled: Boolean(raw.cashOnPickup?.enabled),
        maxOrderAmount:
          raw.cashOnPickup?.maxOrderAmount != null &&
          String(raw.cashOnPickup.maxOrderAmount).trim() !== ''
            ? Number(raw.cashOnPickup.maxOrderAmount)
            : null,
      },
      mobileMoneyProvider:
        raw.mobileMoneyProvider && raw.mobileMoneyProvider !== 'none'
          ? String(raw.mobileMoneyProvider).trim().toLowerCase()
          : null,
      boostEnabled: Boolean(raw.boostEnabled),
      previewToken: raw.previewToken?.trim(),
    };
  }

  private validateInput(
    input: ReturnType<CountryOnboardingWizardService['normalizeInput']>,
    snapshot: ExistingCountrySnapshot
  ): string[] {
    const errors: string[] = [];
    if (!/^[A-Z]{2}$/.test(input.countryCode)) {
      errors.push('Country code must be a 2-letter ISO code.');
    }
    if (!input.countryName) {
      errors.push('Country name is required.');
    }
    if (!SUPPORTED_ONBOARDING_CURRENCIES.has(input.currency)) {
      errors.push(`Currency ${input.currency || '(empty)'} is not supported.`);
    }
    if (
      snapshot.master?.default_currency &&
      String(snapshot.master.default_currency).trim().toUpperCase() !==
        input.currency &&
      snapshot.hasOrdersOrWallets
    ) {
      errors.push(
        `Cannot change currency from ${snapshot.master.default_currency} to ${input.currency} because orders or wallets already exist.`
      );
    }
    if (!/^\+[0-9]{1,4}$/.test(input.dialCode)) {
      errors.push('Dial code must start with + followed by 1 to 4 digits.');
    }
    if (!input.timezone) {
      errors.push('Timezone is required.');
    }
    if (input.regions.length === 0) {
      errors.push('At least one region is required.');
    }
    const checkNum = (label: string, val: number, max?: number) => {
      if (!Number.isFinite(val) || val < 0) {
        errors.push(`${label} must be a non-negative number.`);
      } else if (max !== undefined && val > max) {
        errors.push(`${label} cannot exceed ${max}.`);
      }
    };
    checkNum('Item commission %', input.commissions.itemPercent, 100);
    checkNum('Restaurant commission %', input.commissions.restaurantPercent, 100);
    checkNum('Service fee', input.serviceFee);
    checkNum('Tax rate %', input.tax.ratePercent, 100);
    checkNum('Base delivery fee', input.delivery.baseFee);
    checkNum('Per-km delivery fee', input.delivery.perKmFee);
    checkNum('Max delivery fee', input.delivery.maxDeliveryFee);
    checkNum('Fast delivery fee', input.delivery.fastDeliveryFee);
    checkNum('Failed delivery fee', input.delivery.failedDeliveryFee);
    if (input.delivery.maxDeliveryFee < input.delivery.baseFee) {
      errors.push('Max delivery fee must be at least the base delivery fee.');
    }
    if (
      input.cashOnPickup.maxOrderAmount !== null &&
      (!Number.isFinite(input.cashOnPickup.maxOrderAmount) ||
        input.cashOnPickup.maxOrderAmount <= 0)
    ) {
      errors.push('Cash on pickup cap must be a positive number or blank.');
    }
    return errors;
  }

  private async loadSnapshot(
    query: DatabaseQuery,
    countryCode: string,
    currency: string
  ): Promise<ExistingCountrySnapshot> {
    const [
      masterRows,
      regionRows,
      appRows,
      delivRows,
      slotRows,
      payRows,
      gridRows,
      hqRows,
      hasUsage,
    ] = await Promise.all([
      query<Record<string, any>>(
        `SELECT * FROM public.country_onboarding_configs WHERE TRIM(country_code) = $1 LIMIT 1`,
        [countryCode]
      ),
      query<Record<string, any>>(
        `SELECT id, state_name, currency_code, service_status, delivery_enabled
         FROM public.supported_country_states WHERE TRIM(country_code) = $1 ORDER BY state_name ASC`,
        [countryCode]
      ),
      query<Record<string, any>>(
        `SELECT config_key, data_type, string_value, number_value, boolean_value, json_value
         FROM public.application_configurations WHERE TRIM(country_code) = $1`,
        [countryCode]
      ),
      query<Record<string, any>>(
        `SELECT config_key, config_value, data_type
         FROM public.country_delivery_configs WHERE TRIM(country_code) = $1`,
        [countryCode]
      ),
      query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt FROM public.delivery_time_slots
         WHERE TRIM(country_code) = $1 AND state = '__DEFAULT__'`,
        [countryCode]
      ),
      query<Record<string, any>>(
        `SELECT name, country, active FROM public.supported_payment_systems WHERE TRIM(country) = $1`,
        [countryCode]
      ),
      query<Record<string, any>>(
        `SELECT id, currency, base_percent, cap_percent, hold_percent, hold_days
         FROM public.representative_commission_grids
         WHERE currency::text = $1 AND effective_to IS NULL LIMIT 1`,
        [currency]
      ),
      query<Record<string, any>>(
        `SELECT a.id, a.user_id, a.currency
         FROM public.accounts a
         JOIN public.users u ON u.id = a.user_id
         WHERE u.email = 'hq@rendasua.com'
           AND a.currency::text = $1
           AND a.business_location_id IS NULL
         LIMIT 1`,
        [currency]
      ),
      this.hasCountryUsersOrOrders(query, countryCode),
    ]);

    const appConfigs: Record<string, Record<string, any>> = {};
    for (const r of appRows) appConfigs[r.config_key] = r;

    const deliveryConfigs: Record<string, Record<string, any>> = {};
    for (const r of delivRows) deliveryConfigs[r.config_key] = r;

    return {
      master: masterRows[0] ?? null,
      regions: regionRows,
      appConfigs,
      deliveryConfigs,
      timeSlotsCount: Number(slotRows[0]?.cnt ?? 0),
      paymentSystems: payRows,
      openCommissionGrid: gridRows[0] ?? null,
      hqAccount: hqRows[0] ?? null,
      hasOrdersOrWallets: hasUsage,
    };
  }

  private async hasCountryUsersOrOrders(
    query: DatabaseQuery,
    countryCode: string
  ): Promise<boolean> {
    try {
      const rows = await query<{ exists: boolean }>(
        `SELECT EXISTS (
          SELECT 1 FROM public.users WHERE UPPER(TRIM(country)) = $1
          UNION ALL
          SELECT 1 FROM public.addresses WHERE UPPER(TRIM(country)) = $1
        ) AS exists`,
        [countryCode]
      );
      return Boolean(rows[0]?.exists);
    } catch {
      return false;
    }
  }

  private buildPreviewResponse(
    input: ReturnType<CountryOnboardingWizardService['normalizeInput']>,
    snapshot: ExistingCountrySnapshot,
    isStripe: boolean,
    paymentRail: 'stripe' | 'mobile_money' | 'cash_only',
    cashAtPickupEnabled: boolean,
    dryRun: boolean
  ): OnboardCountryResponseDto {
    const validationErrors = this.validateInput(input, snapshot);
    const overwrite = input.existingPolicy === 'update';
    const isLive = input.launchStatus === 'live';
    const maxPerKm = Math.max(0, input.delivery.maxDeliveryFee - input.delivery.baseFee);
    const freeThreshold =
      input.delivery.freeDeliveryCommissionThreshold ??
      this.defaultFreeDeliveryThreshold(input.currency);

    const diffRows: CountryOnboardingDiffRow[] = [];
    const resolveAction = (
      exists: boolean,
      same: boolean,
      shared = false
    ): CountryOnboardingDiffAction => {
      if (!exists) return 'Create';
      if (shared) return 'Reuse shared';
      if (same) return 'Unchanged';
      return overwrite ? 'Update' : 'Keep existing';
    };

    // 1. country_onboarding_configs
    const masterValue = `country_code = ${input.countryCode}; default_currency = ${input.currency}; signup_enabled = ${isLive}; verification_flow = ${isStripe ? 'stripe_connect' : 'national_id'}; postal_code_required = ${input.postalCodeRequired}; payment_rail = ${paymentRail}; launch_status = ${input.launchStatus}; cash_at_pickup_enabled = ${cashAtPickupEnabled}; boost_enabled = ${isStripe && input.boostEnabled}`;
    const masterSame =
      snapshot.master != null &&
      String(snapshot.master.default_currency).toUpperCase() === input.currency &&
      Boolean(snapshot.master.signup_enabled) === isLive &&
      snapshot.master.payment_rail === paymentRail &&
      snapshot.master.launch_status === input.launchStatus &&
      Boolean(snapshot.master.cash_at_pickup_enabled) === cashAtPickupEnabled;
    diffRows.push({
      id: 'master',
      table: 'country_onboarding_configs',
      group: 'country',
      count: 1,
      value: masterValue,
      action: resolveAction(snapshot.master != null, masterSame),
      before: snapshot.master
        ? `${snapshot.master.default_currency}, ${snapshot.master.verification_flow}, signup_enabled = ${snapshot.master.signup_enabled}, launch_status = ${snapshot.master.launch_status}`
        : undefined,
    });

    // 2. supported_country_states
    const existingRegionNames = new Set(
      snapshot.regions.map((r) => String(r.state_name).trim().toLowerCase())
    );
    const newRegionsCount = input.regions.filter(
      (r) => !existingRegionNames.has(r.toLowerCase())
    ).length;
    const regionAction: CountryOnboardingDiffAction =
      snapshot.regions.length === 0
        ? 'Create'
        : newRegionsCount > 0 || overwrite
          ? 'Update'
          : 'Keep existing';
    diffRows.push({
      id: 'regions',
      table: 'supported_country_states',
      group: 'country',
      count:
        snapshot.regions.length === 0
          ? input.regions.length
          : overwrite
            ? input.regions.length
            : newRegionsCount,
      value: `${input.regions.length} regions (${input.regions.slice(0, 3).join(', ')}${input.regions.length > 3 ? ', …' : ''}); currency_code = ${input.currency}; service_status = ${isLive ? 'active' : 'inactive'}; delivery_enabled = ${input.delivery.enabled}`,
      action: regionAction,
      before:
        snapshot.regions.length > 0
          ? `${snapshot.regions.length} existing regions`
          : undefined,
    });

    // 3. application_configurations
    const pushApp = (
      id: string,
      key: string,
      group: 'country' | 'pricing' | 'payments',
      col: 'number_value' | 'string_value' | 'json_value',
      val: string
    ) => {
      const existing = snapshot.appConfigs[key];
      const existingVal = existing
        ? col === 'number_value'
          ? String(Number(existing.number_value))
          : col === 'json_value'
            ? JSON.stringify(existing.json_value)
            : String(existing.string_value ?? '')
        : undefined;
      diffRows.push({
        id,
        table: 'application_configurations',
        group,
        count: 1,
        value: `${key} → ${col} = ${val}`,
        action: resolveAction(existing != null, existingVal === val),
        before: existingVal,
      });
    };

    pushApp('item', 'item_commission_percentage', 'pricing', 'number_value', String(input.commissions.itemPercent));
    pushApp('restaurant', 'restaurant_commission_percentage', 'pricing', 'number_value', String(input.commissions.restaurantPercent));
    pushApp('service', 'service_fee', 'pricing', 'number_value', String(input.serviceFee));
    pushApp('agreement', 'merchant_agreement_provider', 'country', 'string_value', 'in_app');
    pushApp('cancel', 'cancellation_fee_percent', 'pricing', 'number_value', isStripe ? '0' : '30');
    pushApp('failedPercent', 'failed_delivery_fee_percent', 'pricing', 'number_value', '30');
    for (const k of AGENT_DELIVERY_COMMISSION_KEYS) {
      pushApp(k, k, 'pricing', 'number_value', '80');
    }
    const taxMode = !input.tax.collectTax
      ? 'none'
      : isStripe
        ? 'stripe_tax'
        : 'fixed';
    pushApp(
      'tax',
      'country_tax',
      'pricing',
      'json_value',
      JSON.stringify({ mode: taxMode, rate_percent: input.tax.ratePercent })
    );
    pushApp(
      'cash',
      'cash_pickup_defaults',
      'payments',
      'json_value',
      JSON.stringify({
        enabled: cashAtPickupEnabled,
        max_cash_order_amount: input.cashOnPickup.maxOrderAmount,
      })
    );
    pushApp('food', 'cash_pickup_noshow_grace_minutes_food', 'payments', 'number_value', '45');
    pushApp('retail', 'cash_pickup_noshow_grace_minutes_retail', 'payments', 'number_value', '120');
    pushApp('expire', 'cash_pickup_stale_expire_hours', 'payments', 'number_value', '24');

    // 4. country_delivery_configs
    const pushDel = (id: string, key: string, type: string, val: string) => {
      const existing = snapshot.deliveryConfigs[key];
      const existingVal = existing ? String(existing.config_value) : undefined;
      diffRows.push({
        id,
        table: 'country_delivery_configs',
        group: 'delivery',
        count: 1,
        value: `${key} → config_value = ${val} (${type})`,
        action: resolveAction(existing != null, existingVal === val),
        before: existingVal,
      });
    };

    pushDel('base', 'normal_delivery_base_fee', 'number', String(input.delivery.baseFee));
    pushDel('fast', 'fast_delivery_base_fee', 'number', String(input.delivery.fastDeliveryFee));
    pushDel('perKm', 'per_km_delivery_fee', 'number', String(input.delivery.perKmFee));
    pushDel('maxPerKm', 'max_per_km_delivery_fee', 'number', String(maxPerKm));
    pushDel('max', 'max_delivery_fee', 'number', String(input.delivery.maxDeliveryFee));
    pushDel('free', 'free_delivery_commission_threshold', 'number', String(freeThreshold));
    pushDel('failed', 'failed_delivery_fees', 'number', String(input.delivery.failedDeliveryFee));
    pushDel('currency', 'currency', 'string', input.currency);
    pushDel('timezone', 'timezone', 'string', input.timezone);
    pushDel('radius', 'delivery_availability_radius_km', 'number', String(input.delivery.availabilityRadiusKm ?? 5));
    pushDel('sla', 'fast_delivery_sla', 'number', String(input.delivery.fastDeliverySlaHours ?? 4));
    pushDel('fastEnabled', 'fast_delivery_enabled', 'boolean', String(input.delivery.enabled));
    pushDel('hours', 'fast_delivery_service_hours', 'json', JSON.stringify(DEFAULT_FAST_DELIVERY_HOURS));

    // 5. delivery_time_slots
    diffRows.push({
      id: 'slots',
      table: 'delivery_time_slots',
      group: 'delivery',
      count: snapshot.timeSlotsCount >= 6 && !overwrite ? 0 : 6,
      value:
        'state = __DEFAULT__; 3 standard (08:00–20:00, 10 orders) + 3 fast (09:00–20:00, 5 orders)',
      action: resolveAction(snapshot.timeSlotsCount >= 6, snapshot.timeSlotsCount >= 6),
      before:
        snapshot.timeSlotsCount > 0
          ? `${snapshot.timeSlotsCount} __DEFAULT__ slots`
          : undefined,
    });

    // 6. supported_payment_systems
    if (isStripe) {
      const existingStripe = snapshot.paymentSystems.find(
        (p) => String(p.name).toLowerCase() === 'stripe'
      );
      diffRows.push({
        id: 'stripe',
        table: 'supported_payment_systems',
        group: 'payments',
        count: 1,
        value: `name = stripe; country = ${input.countryCode}; active = ${isLive}`,
        action: resolveAction(
          existingStripe != null,
          existingStripe != null && Boolean(existingStripe.active) === isLive
        ),
        before: existingStripe ? `active = ${existingStripe.active}` : undefined,
      });
    } else if (input.mobileMoneyProvider) {
      const existingMomo = snapshot.paymentSystems.find(
        (p) => String(p.name).toLowerCase() === input.mobileMoneyProvider
      );
      diffRows.push({
        id: 'momo',
        table: 'supported_payment_systems',
        group: 'payments',
        count: 1,
        value: `name = ${input.mobileMoneyProvider}; country = ${input.countryCode}; active = false`,
        action: resolveAction(existingMomo != null, existingMomo != null),
        before: existingMomo ? `active = ${existingMomo.active}` : undefined,
      });
    }

    // 7. representative_commission_grids (shared per currency)
    diffRows.push({
      id: 'grid',
      table: 'representative_commission_grids',
      group: 'payments',
      count: snapshot.openCommissionGrid ? 0 : 1,
      value: `currency = ${input.currency}; base_percent = 10; cap_percent = 10; hold_percent = 0; hold_days = 0`,
      action: resolveAction(snapshot.openCommissionGrid != null, true, true),
      before: snapshot.openCommissionGrid
        ? `Shared ${input.currency} grid (base ${snapshot.openCommissionGrid.base_percent}%)`
        : undefined,
    });

    // 8. accounts (HQ wallet per currency)
    diffRows.push({
      id: 'hq',
      table: 'accounts',
      group: 'payments',
      count: snapshot.hqAccount ? 0 : 1,
      value: `user_id = Rendasua HQ; currency = ${input.currency}; business_location_id = null; available_balance = 0`,
      action: resolveAction(snapshot.hqAccount != null, true, true),
      before: snapshot.hqAccount
        ? `Existing HQ ${input.currency} account`
        : undefined,
    });

    const readinessChecks: CountryOnboardingReadinessCheck[] = [
      {
        id: 'rail',
        label: 'Payment rail & checkout',
        status: 'ready',
        detail: isStripe
          ? `Stripe Connect rail (${input.currency})${cashAtPickupEnabled ? ' + Cash at Pickup enabled' : ''}.`
          : `Non-Stripe rail — Cash at Pickup is automatically enabled (${input.currency}).`,
      },
      {
        id: 'commissions',
        label: 'Commission & referral rules',
        status: 'ready',
        detail: `${input.commissions.itemPercent}% item, ${input.commissions.restaurantPercent}% restaurant, 10% immediate referring-agent net-profit credit (no clawback).`,
      },
      {
        id: 'delivery',
        label: 'Delivery pricing & slots',
        status: input.delivery.enabled ? 'ready' : 'warning',
        detail: input.delivery.enabled
          ? `Delivery enabled across ${input.regions.length} regions with 6 default slots.`
          : `Pickup-first launch (delivery_enabled = false); fees and 6 default slots are still seeded.`,
      },
      {
        id: 'boosts',
        label: 'Paid promotions / boosts',
        status: isStripe && input.boostEnabled ? 'ready' : 'warning',
        detail:
          isStripe && input.boostEnabled
            ? 'Boosts enabled on Stripe rail.'
            : 'Boosts stay disabled until an active online payment rail and currency package prices are configured.',
      },
    ];

    const previewToken = this.computePreviewToken(input, snapshot);

    return {
      dryRun,
      countryCode: input.countryCode,
      countryName: input.countryName,
      paymentRail,
      cashAtPickupEnabled,
      launchStatus: input.launchStatus,
      previewToken,
      validationErrors,
      diffRows,
      counts: this.countDiffActions(diffRows),
      readinessChecks,
    };
  }

  private async upsertSupportedCountryState(
    query: DatabaseQuery,
    row: SupportedCountryStateUpsert
  ): Promise<void> {
    const values = [
      row.countryCode,
      row.countryName,
      row.region,
      row.currency,
      row.serviceStatus,
      row.deliveryEnabled,
      row.isLive,
      row.actorUserId,
    ];
    if (row.overwrite) {
      await this.updateSupportedCountryState(query, values);
    }
    await this.insertSupportedCountryStateIfMissing(query, values);
  }

  private async updateSupportedCountryState(
    query: DatabaseQuery,
    values: unknown[]
  ): Promise<void> {
    await query(
      `UPDATE public.supported_country_states SET
         country_name = $2,
         currency_code = $4,
         service_status = $5,
         delivery_enabled = $6,
         launch_date = COALESCE(launch_date, CASE WHEN $7 THEN CURRENT_DATE ELSE NULL END),
         updated_by = $8,
         updated_at = NOW()
       WHERE TRIM(country_code) = $1 AND state_name = $3`,
      values
    );
  }

  private async insertSupportedCountryStateIfMissing(
    query: DatabaseQuery,
    values: unknown[]
  ): Promise<void> {
    await query(
      `INSERT INTO public.supported_country_states (
         country_code, country_name, state_name, currency_code,
         service_status, delivery_enabled, launch_date, created_by, updated_by
       )
       SELECT $1, $2, $3, $4, $5, $6, CASE WHEN $7 THEN CURRENT_DATE ELSE NULL END, $8, $8
       WHERE NOT EXISTS (
         SELECT 1 FROM public.supported_country_states
         WHERE TRIM(country_code) = $1 AND state_name = $3
       )`,
      values
    );
  }

  private async applyUpserts(
    query: DatabaseQuery,
    input: ReturnType<CountryOnboardingWizardService['normalizeInput']>,
    snapshot: ExistingCountrySnapshot,
    isStripe: boolean,
    paymentRail: 'stripe' | 'mobile_money' | 'cash_only',
    cashAtPickupEnabled: boolean,
    actorUserId: string
  ): Promise<void> {
    const overwrite = input.existingPolicy === 'update';
    const isLive = input.launchStatus === 'live';
    const currencyDecimals = ZERO_DECIMAL_CURRENCIES.has(input.currency) ? 0 : 2;
    const signupOtpChannel = input.marketRegion === 'africa' ? 'sms' : 'email';
    const taxMode = !input.tax.collectTax
      ? 'none'
      : isStripe
        ? 'stripe_tax'
        : 'fixed';
    const maxPerKm = Math.max(0, input.delivery.maxDeliveryFee - input.delivery.baseFee);
    const freeThreshold =
      input.delivery.freeDeliveryCommissionThreshold ??
      this.defaultFreeDeliveryThreshold(input.currency);

    // 1. Master country_onboarding_configs
    if (!snapshot.master || overwrite) {
      await query(
        `INSERT INTO public.country_onboarding_configs (
          country_code, country_name, country_aliases, dial_code, default_language,
          timezone, currency_decimals, market_region, payment_rail, signup_otp_channel,
          launch_status, boost_enabled, tax_mode, tax_rate_percent, diaspora_payer_enabled,
          cash_at_pickup_enabled, max_cash_order_amount, signup_enabled,
          postal_code_required, verification_flow, default_currency
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21
        )
        ON CONFLICT (country_code) DO UPDATE SET
          country_name = EXCLUDED.country_name,
          country_aliases = EXCLUDED.country_aliases,
          dial_code = EXCLUDED.dial_code,
          default_language = EXCLUDED.default_language,
          timezone = EXCLUDED.timezone,
          currency_decimals = EXCLUDED.currency_decimals,
          market_region = EXCLUDED.market_region,
          payment_rail = EXCLUDED.payment_rail,
          signup_otp_channel = EXCLUDED.signup_otp_channel,
          launch_status = EXCLUDED.launch_status,
          boost_enabled = EXCLUDED.boost_enabled,
          tax_mode = EXCLUDED.tax_mode,
          tax_rate_percent = EXCLUDED.tax_rate_percent,
          diaspora_payer_enabled = EXCLUDED.diaspora_payer_enabled,
          cash_at_pickup_enabled = EXCLUDED.cash_at_pickup_enabled,
          max_cash_order_amount = EXCLUDED.max_cash_order_amount,
          signup_enabled = EXCLUDED.signup_enabled,
          postal_code_required = EXCLUDED.postal_code_required,
          verification_flow = EXCLUDED.verification_flow,
          default_currency = EXCLUDED.default_currency,
          updated_at = NOW()`,
        [
          input.countryCode,
          input.countryName,
          input.countryAliases,
          input.dialCode,
          input.defaultLanguage,
          input.timezone,
          currencyDecimals,
          input.marketRegion,
          paymentRail,
          signupOtpChannel,
          input.launchStatus,
          isStripe && input.boostEnabled,
          taxMode,
          input.tax.ratePercent,
          isStripe,
          cashAtPickupEnabled,
          input.cashOnPickup.maxOrderAmount,
          isLive,
          input.postalCodeRequired,
          isStripe ? 'stripe_connect' : 'national_id',
          input.currency,
        ]
      );
    }

    // 2. supported_country_states (non-destructive upsert by state_name;
    //    state_code was dropped in 1760277027624 and has no unique replacement)
    for (const region of input.regions) {
      await this.upsertSupportedCountryState(query, {
        countryCode: input.countryCode,
        countryName: input.countryName,
        region,
        currency: input.currency,
        serviceStatus: isLive ? 'active' : 'inactive',
        deliveryEnabled: input.delivery.enabled,
        isLive,
        actorUserId: actorUserId || null,
        overwrite,
      });
    }

    // 3. application_configurations
    const upsertAppConfig = async (
      key: string,
      name: string,
      dataType: 'number' | 'string' | 'json',
      value: number | string | Record<string, unknown>
    ) => {
      if (snapshot.appConfigs[key] && !overwrite) return;
      const numVal = dataType === 'number' ? Number(value) : null;
      const strVal = dataType === 'string' ? String(value) : null;
      const jsonVal = dataType === 'json' ? JSON.stringify(value) : null;
      await query(
        `INSERT INTO public.application_configurations (
          config_key, config_name, description, data_type,
          string_value, number_value, json_value, country_code,
          status, version, tags, created_by, updated_by
        ) VALUES ($1, $2, $2, $3, $4, $5, $6::jsonb, $7, 'active', 1, ARRAY['country-onboarding'], $8, $8)
        ON CONFLICT (config_key, country_code) DO UPDATE SET
          data_type = EXCLUDED.data_type,
          string_value = EXCLUDED.string_value,
          number_value = EXCLUDED.number_value,
          json_value = EXCLUDED.json_value,
          status = 'active',
          version = public.application_configurations.version + 1,
          updated_by = EXCLUDED.updated_by,
          updated_at = NOW()`,
        [key, name, dataType, strVal, numVal, jsonVal, input.countryCode, actorUserId || null]
      );
    };

    await upsertAppConfig('item_commission_percentage', 'Item commission percentage', 'number', input.commissions.itemPercent);
    await upsertAppConfig('restaurant_commission_percentage', 'Restaurant commission percentage', 'number', input.commissions.restaurantPercent);
    await upsertAppConfig('service_fee', 'Client service fee', 'number', input.serviceFee);
    await upsertAppConfig('merchant_agreement_provider', 'Merchant agreement provider', 'string', 'in_app');
    await upsertAppConfig('cancellation_fee_percent', 'Order cancellation fee percent', 'number', isStripe ? 0 : 30);
    await upsertAppConfig('failed_delivery_fee_percent', 'Failed delivery fee percent', 'number', 30);
    for (const k of AGENT_DELIVERY_COMMISSION_KEYS) {
      await upsertAppConfig(k, k, 'number', 80);
    }
    await upsertAppConfig('country_tax', 'Country tax configuration', 'json', {
      mode: taxMode,
      rate_percent: input.tax.ratePercent,
    });
    await upsertAppConfig('cash_pickup_defaults', 'Cash at Pickup defaults for new locations', 'json', {
      enabled: cashAtPickupEnabled,
      max_cash_order_amount: input.cashOnPickup.maxOrderAmount,
    });
    await upsertAppConfig('cash_pickup_noshow_grace_minutes_food', 'Cash pickup no-show grace (food)', 'number', 45);
    await upsertAppConfig('cash_pickup_noshow_grace_minutes_retail', 'Cash pickup no-show grace (retail)', 'number', 120);
    await upsertAppConfig('cash_pickup_stale_expire_hours', 'Cash pickup stale expire hours', 'number', 24);

    // 4. country_delivery_configs
    const delivEntries: Array<[string, string, 'number' | 'string' | 'boolean' | 'json']> = [
      ['normal_delivery_base_fee', String(input.delivery.baseFee), 'number'],
      ['fast_delivery_base_fee', String(input.delivery.fastDeliveryFee), 'number'],
      ['per_km_delivery_fee', String(input.delivery.perKmFee), 'number'],
      ['max_per_km_delivery_fee', String(maxPerKm), 'number'],
      ['max_delivery_fee', String(input.delivery.maxDeliveryFee), 'number'],
      ['free_delivery_commission_threshold', String(freeThreshold), 'number'],
      ['failed_delivery_fees', String(input.delivery.failedDeliveryFee), 'number'],
      ['currency', input.currency, 'string'],
      ['timezone', input.timezone, 'string'],
      ['delivery_availability_radius_km', String(input.delivery.availabilityRadiusKm ?? 5), 'number'],
      ['fast_delivery_sla', String(input.delivery.fastDeliverySlaHours ?? 4), 'number'],
      ['fast_delivery_enabled', String(input.delivery.enabled), 'boolean'],
      ['fast_delivery_service_hours', JSON.stringify(DEFAULT_FAST_DELIVERY_HOURS), 'json'],
    ];

    for (const [key, val, type] of delivEntries) {
      if (snapshot.deliveryConfigs[key] && !overwrite) continue;
      await query(
        `INSERT INTO public.country_delivery_configs (country_code, config_key, config_value, data_type)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (country_code, config_key) DO UPDATE SET
           config_value = EXCLUDED.config_value,
           data_type = EXCLUDED.data_type,
           updated_at = NOW()`,
        [input.countryCode, key, val, type]
      );
    }

    // 5. delivery_time_slots (__DEFAULT__)
    for (const slot of DEFAULT_TIME_SLOTS) {
      const existingSlot = await query<{ id: string }>(
        `SELECT id FROM public.delivery_time_slots
         WHERE TRIM(country_code) = $1 AND state = '__DEFAULT__'
           AND slot_name = $2 AND slot_type = $3
         LIMIT 1`,
        [input.countryCode, slot.slot_name, slot.slot_type]
      );
      if (existingSlot.length === 0) {
        await query(
          `INSERT INTO public.delivery_time_slots (
            country_code, state, slot_name, slot_type, start_time, end_time,
            is_active, max_orders_per_slot, display_order
          ) VALUES ($1, '__DEFAULT__', $2, $3, $4, $5, true, $6, $7)`,
          [
            input.countryCode,
            slot.slot_name,
            slot.slot_type,
            slot.start_time,
            slot.end_time,
            slot.max_orders_per_slot,
            slot.display_order,
          ]
        );
      } else if (overwrite) {
        await query(
          `UPDATE public.delivery_time_slots
           SET start_time = $2, end_time = $3, max_orders_per_slot = $4,
               display_order = $5, is_active = true, updated_at = NOW()
           WHERE id = $1`,
          [
            existingSlot[0].id,
            slot.start_time,
            slot.end_time,
            slot.max_orders_per_slot,
            slot.display_order,
          ]
        );
      }
    }

    // 6. supported_payment_systems
    if (isStripe) {
      await query(
        overwrite
          ? `INSERT INTO public.supported_payment_systems (name, country, active)
             VALUES ('stripe', $1, $2)
             ON CONFLICT (name, country) DO UPDATE SET active = EXCLUDED.active, updated_at = NOW()`
          : `INSERT INTO public.supported_payment_systems (name, country, active)
             VALUES ('stripe', $1, $2)
             ON CONFLICT (name, country) DO NOTHING`,
        [input.countryCode, isLive]
      );
    } else if (input.mobileMoneyProvider) {
      await query(
        `INSERT INTO public.supported_payment_systems (name, country, active)
         VALUES ($1, $2, false)
         ON CONFLICT (name, country) DO NOTHING`,
        [input.mobileMoneyProvider, input.countryCode]
      );
    }

    // 7. representative_commission_grids (10% net profit, 0% holdback, 0 fixed bonuses)
    if (!snapshot.openCommissionGrid) {
      await query(
        `INSERT INTO public.representative_commission_grids (
          currency, effective_from, effective_to,
          base_percent, cap_percent, hold_percent, hold_days,
          registration_target, objective_threshold_percent,
          activation_amount, activation_min_sales, activation_window_days,
          fast_start_amount, fast_start_min_registrations, fast_start_window_days, fast_start_weekly_sales,
          quarterly_amount, quarterly_min_weeks, quarterly_week_span, quarterly_min_registrations_per_week, quarterly_min_weekly_sales,
          courier_amount, courier_min_deliveries, courier_window_days, courier_max_per_month,
          ambassador_amount, ambassador_min_registrations, ambassador_window_days,
          inactive_days
        ) VALUES (
          $1::public.currency_enum, NOW(), NULL,
          10, 10, 0, 0,
          0, 0,
          0, 0, 0,
          0, 0, 0, 0,
          0, 0, 0, 0, 0,
          0, 0, 0, 0,
          0, 0, 0,
          90
        )
        ON CONFLICT DO NOTHING`,
        [input.currency]
      );
    }

    // 8. Rendasua HQ zero-balance account for the currency
    if (!snapshot.hqAccount) {
      const hqUsers = await query<{ id: string }>(
        `SELECT id FROM public.users WHERE email = 'hq@rendasua.com' LIMIT 1`
      );
      if (hqUsers.length > 0) {
        await query(
          `INSERT INTO public.accounts (user_id, currency, business_location_id, available_balance, withheld_balance, is_active)
           SELECT $1, $2::public.currency_enum, NULL, 0, 0, true
           WHERE NOT EXISTS (
             SELECT 1 FROM public.accounts
             WHERE user_id = $1 AND currency::text = $2 AND business_location_id IS NULL
           )`,
          [hqUsers[0].id, input.currency]
        );
      }
    }
  }

  private computePreviewToken(
    input: ReturnType<CountryOnboardingWizardService['normalizeInput']>,
    snapshot: ExistingCountrySnapshot
  ): string {
    const payload = JSON.stringify({
      countryCode: input.countryCode,
      currency: input.currency,
      existingPolicy: input.existingPolicy,
      launchStatus: input.launchStatus,
      regions: input.regions,
      master: snapshot.master,
      regionsCount: snapshot.regions.length,
      appKeys: Object.keys(snapshot.appConfigs).sort(),
      delivKeys: Object.keys(snapshot.deliveryConfigs).sort(),
      timeSlotsCount: snapshot.timeSlotsCount,
      paymentSystems: snapshot.paymentSystems,
      hasGrid: Boolean(snapshot.openCommissionGrid),
      hasHq: Boolean(snapshot.hqAccount),
    });
    return createHash('sha256').update(payload).digest('hex').slice(0, 32);
  }

  private countDiffActions(rows: CountryOnboardingDiffRow[]) {
    return {
      create: rows.filter((r) => r.action === 'Create').length,
      update: rows.filter((r) => r.action === 'Update').length,
      keepExisting: rows.filter((r) => r.action === 'Keep existing').length,
      unchanged: rows.filter((r) => r.action === 'Unchanged').length,
      reuseShared: rows.filter((r) => r.action === 'Reuse shared').length,
    };
  }

  private defaultFreeDeliveryThreshold(currency: string): number {
    if (currency === 'XOF' || currency === 'XAF') return 10000;
    if (currency === 'KES') return 2000;
    if (currency === 'GBP' || currency === 'EUR' || currency === 'USD' || currency === 'CAD') {
      return 15;
    }
    return 100;
  }

  private requireCountryCode(raw: string): string {
    const code = String(raw || '').trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(code)) {
      throw new BadRequestException('countryCode must be a 2-letter ISO code');
    }
    return code;
  }

  private mapRunRow(r: Record<string, any>): CountryOnboardingRunSummaryDto {
    return {
      id: String(r.id),
      countryCode: String(r.country_code).trim().toUpperCase(),
      action: r.action,
      status: r.status,
      existingPolicy: r.existing_policy,
      launchStatus: r.launch_status,
      actorUserId: r.actor_user_id ?? null,
      createdAt:
        r.created_at instanceof Date
          ? r.created_at.toISOString()
          : String(r.created_at),
    };
  }

  private async invalidateCountryCaches(): Promise<void> {
    this.publicCountryOnboardingService.invalidateCache();
    try {
      await this.catalogCacheService.del(SUPPORTED_COUNTRIES_CACHE_KEY);
    } catch (err: any) {
      this.logger.warn(
        `Failed to invalidate supported-countries cache: ${err?.message}`
      );
    }
  }
}

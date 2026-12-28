import { Injectable, Logger } from '@nestjs/common';
import { HasuraSystemService } from '../hasura/hasura-system.service';

export type CountryVerificationFlow = 'stripe_connect' | 'national_id';
export type CountryPaymentRail = 'stripe' | 'mobile_money' | 'cash_only';
export type CountryLaunchStatus = 'preview' | 'live' | 'paused';
export type CountryMarketRegion = 'africa' | 'other';
export type CountryTaxMode = 'none' | 'stripe_tax' | 'fixed';

export const STRIPE_CONNECT_COUNTRIES = new Set<string>([
  'US', 'CA', 'GB', 'IE', 'FR', 'DE', 'ES', 'IT', 'NL', 'BE', 'LU', 'AT',
  'PT', 'CH', 'SE', 'NO', 'DK', 'FI', 'PL', 'CZ', 'EE', 'LV', 'LT', 'SI',
  'SK', 'GR', 'MT', 'CY', 'HU', 'RO', 'BG', 'HR', 'AU', 'NZ', 'JP', 'SG',
  'HK', 'PH', 'MX', 'AE',
]);

export const ZERO_DECIMAL_CURRENCIES = new Set<string>([
  'XAF', 'XOF', 'JPY', 'KRW', 'UGX', 'RWF', 'BIF',
]);

export const SUPPORTED_ONBOARDING_CURRENCIES = new Set<string>([
  'USD', 'EUR', 'GBP', 'JPY', 'CNY', 'CHF', 'CAD', 'AUD', 'XAF', 'XOF',
  'NGN', 'ZAR', 'EGP', 'KES', 'GHS', 'MAD', 'TND', 'DZD', 'ETB', 'UGX',
  'TZS', 'MWK', 'ZMW', 'BWP', 'MUR', 'SCR', 'CDF', 'RWF', 'BIF', 'INR',
  'KRW', 'SGD', 'HKD', 'THB', 'MYR', 'IDR', 'PHP', 'VND', 'PKR', 'SEK',
  'NOK', 'DKK', 'PLN', 'CZK', 'HUF', 'RON', 'BRL', 'MXN', 'AED', 'SAR',
]);

export interface CountryOnboardingConfig {
  countryCode: string;
  signupEnabled: boolean;
  postalCodeRequired: boolean;
  verificationFlow: CountryVerificationFlow;
  defaultCurrency: string;
  countryName?: string | null;
  countryAliases?: string[];
  dialCode?: string | null;
  defaultLanguage?: 'en' | 'fr';
  timezone?: string;
  currencyDecimals?: number;
  marketRegion?: CountryMarketRegion;
  paymentRail?: CountryPaymentRail;
  signupOtpChannel?: 'sms' | 'email';
  launchStatus?: CountryLaunchStatus;
  boostEnabled?: boolean;
  taxMode?: CountryTaxMode;
  taxRatePercent?: number;
  diasporaPayerEnabled?: boolean;
  cashAtPickupEnabled?: boolean;
  maxCashOrderAmount?: number | null;
}

const CACHE_TTL_MS = 60_000;

/** Fallback when table is missing or empty — matches seeded markets. */
const FALLBACK_CONFIGS: CountryOnboardingConfig[] = [
  {
    countryCode: 'CM',
    countryName: 'Cameroon',
    countryAliases: ['CAMEROON', 'CAMEROUN'],
    dialCode: '+237',
    defaultLanguage: 'fr',
    timezone: 'Africa/Douala',
    currencyDecimals: 0,
    marketRegion: 'africa',
    paymentRail: 'mobile_money',
    signupOtpChannel: 'sms',
    launchStatus: 'live',
    boostEnabled: true,
    taxMode: 'none',
    taxRatePercent: 0,
    diasporaPayerEnabled: false,
    cashAtPickupEnabled: true,
    maxCashOrderAmount: null,
    signupEnabled: true,
    postalCodeRequired: false,
    verificationFlow: 'national_id',
    defaultCurrency: 'XAF',
  },
  {
    countryCode: 'GA',
    countryName: 'Gabon',
    countryAliases: ['GABON'],
    dialCode: '+241',
    defaultLanguage: 'fr',
    timezone: 'Africa/Libreville',
    currencyDecimals: 0,
    marketRegion: 'africa',
    paymentRail: 'mobile_money',
    signupOtpChannel: 'sms',
    launchStatus: 'live',
    boostEnabled: true,
    taxMode: 'none',
    taxRatePercent: 0,
    diasporaPayerEnabled: false,
    cashAtPickupEnabled: true,
    maxCashOrderAmount: null,
    signupEnabled: true,
    postalCodeRequired: false,
    verificationFlow: 'national_id',
    defaultCurrency: 'XAF',
  },
  {
    countryCode: 'TG',
    countryName: 'Togo',
    countryAliases: ['TOGO'],
    dialCode: '+228',
    defaultLanguage: 'fr',
    timezone: 'Africa/Lome',
    currencyDecimals: 0,
    marketRegion: 'africa',
    paymentRail: 'cash_only',
    signupOtpChannel: 'sms',
    launchStatus: 'live',
    boostEnabled: false,
    taxMode: 'none',
    taxRatePercent: 0,
    diasporaPayerEnabled: false,
    cashAtPickupEnabled: true,
    maxCashOrderAmount: null,
    signupEnabled: true,
    postalCodeRequired: false,
    verificationFlow: 'national_id',
    defaultCurrency: 'XOF',
  },
  {
    countryCode: 'BJ',
    countryName: 'Benin',
    countryAliases: ['BENIN', 'BÉNIN'],
    dialCode: '+229',
    defaultLanguage: 'fr',
    timezone: 'Africa/Porto-Novo',
    currencyDecimals: 0,
    marketRegion: 'africa',
    paymentRail: 'cash_only',
    signupOtpChannel: 'sms',
    launchStatus: 'live',
    boostEnabled: false,
    taxMode: 'none',
    taxRatePercent: 0,
    diasporaPayerEnabled: false,
    cashAtPickupEnabled: true,
    maxCashOrderAmount: null,
    signupEnabled: true,
    postalCodeRequired: false,
    verificationFlow: 'national_id',
    defaultCurrency: 'XOF',
  },
  {
    countryCode: 'CI',
    countryName: "Côte d'Ivoire",
    countryAliases: ["COTE D'IVOIRE", 'IVORY COAST'],
    dialCode: '+225',
    defaultLanguage: 'fr',
    timezone: 'Africa/Abidjan',
    currencyDecimals: 0,
    marketRegion: 'africa',
    paymentRail: 'cash_only',
    signupOtpChannel: 'sms',
    launchStatus: 'live',
    boostEnabled: false,
    taxMode: 'none',
    taxRatePercent: 0,
    diasporaPayerEnabled: false,
    cashAtPickupEnabled: true,
    maxCashOrderAmount: null,
    signupEnabled: true,
    postalCodeRequired: false,
    verificationFlow: 'national_id',
    defaultCurrency: 'XOF',
  },
  {
    countryCode: 'CG',
    countryName: 'Republic of the Congo',
    countryAliases: ['CONGO', 'REPUBLIC OF THE CONGO', 'CONGO-BRAZZAVILLE'],
    dialCode: '+242',
    defaultLanguage: 'fr',
    timezone: 'Africa/Brazzaville',
    currencyDecimals: 0,
    marketRegion: 'africa',
    paymentRail: 'cash_only',
    signupOtpChannel: 'sms',
    launchStatus: 'live',
    boostEnabled: false,
    taxMode: 'none',
    taxRatePercent: 0,
    diasporaPayerEnabled: false,
    cashAtPickupEnabled: true,
    maxCashOrderAmount: null,
    signupEnabled: true,
    postalCodeRequired: false,
    verificationFlow: 'national_id',
    defaultCurrency: 'XAF',
  },
  {
    countryCode: 'CD',
    countryName: 'Democratic Republic of the Congo',
    countryAliases: ['DR CONGO', 'DRC', 'RDC'],
    dialCode: '+243',
    defaultLanguage: 'fr',
    timezone: 'Africa/Kinshasa',
    currencyDecimals: 2,
    marketRegion: 'africa',
    paymentRail: 'cash_only',
    signupOtpChannel: 'sms',
    launchStatus: 'live',
    boostEnabled: false,
    taxMode: 'none',
    taxRatePercent: 0,
    diasporaPayerEnabled: false,
    cashAtPickupEnabled: true,
    maxCashOrderAmount: null,
    signupEnabled: true,
    postalCodeRequired: false,
    verificationFlow: 'national_id',
    defaultCurrency: 'CDF',
  },
  {
    countryCode: 'SN',
    countryName: 'Senegal',
    countryAliases: ['SENEGAL', 'SÉNÉGAL'],
    dialCode: '+221',
    defaultLanguage: 'fr',
    timezone: 'Africa/Dakar',
    currencyDecimals: 0,
    marketRegion: 'africa',
    paymentRail: 'cash_only',
    signupOtpChannel: 'sms',
    launchStatus: 'live',
    boostEnabled: false,
    taxMode: 'none',
    taxRatePercent: 0,
    diasporaPayerEnabled: false,
    cashAtPickupEnabled: true,
    maxCashOrderAmount: null,
    signupEnabled: true,
    postalCodeRequired: false,
    verificationFlow: 'national_id',
    defaultCurrency: 'XOF',
  },
  {
    countryCode: 'US',
    countryName: 'United States',
    countryAliases: ['UNITED STATES', 'USA'],
    dialCode: '+1',
    defaultLanguage: 'en',
    timezone: 'America/New_York',
    currencyDecimals: 2,
    marketRegion: 'other',
    paymentRail: 'stripe',
    signupOtpChannel: 'email',
    launchStatus: 'live',
    boostEnabled: true,
    taxMode: 'stripe_tax',
    taxRatePercent: 0,
    diasporaPayerEnabled: true,
    cashAtPickupEnabled: false,
    maxCashOrderAmount: null,
    signupEnabled: true,
    postalCodeRequired: true,
    verificationFlow: 'stripe_connect',
    defaultCurrency: 'USD',
  },
  {
    countryCode: 'CA',
    countryName: 'Canada',
    countryAliases: ['CANADA'],
    dialCode: '+1',
    defaultLanguage: 'en',
    timezone: 'America/Toronto',
    currencyDecimals: 2,
    marketRegion: 'other',
    paymentRail: 'stripe',
    signupOtpChannel: 'email',
    launchStatus: 'live',
    boostEnabled: true,
    taxMode: 'stripe_tax',
    taxRatePercent: 0,
    diasporaPayerEnabled: true,
    cashAtPickupEnabled: false,
    maxCashOrderAmount: null,
    signupEnabled: true,
    postalCodeRequired: true,
    verificationFlow: 'stripe_connect',
    defaultCurrency: 'CAD',
  },
  {
    countryCode: 'PH',
    countryName: 'Philippines',
    countryAliases: ['PHILIPPINES'],
    dialCode: '+63',
    defaultLanguage: 'en',
    timezone: 'Asia/Manila',
    currencyDecimals: 2,
    marketRegion: 'other',
    paymentRail: 'stripe',
    signupOtpChannel: 'email',
    launchStatus: 'live',
    boostEnabled: true,
    taxMode: 'none',
    taxRatePercent: 0,
    diasporaPayerEnabled: true,
    cashAtPickupEnabled: false,
    maxCashOrderAmount: null,
    signupEnabled: true,
    postalCodeRequired: true,
    verificationFlow: 'stripe_connect',
    defaultCurrency: 'PHP',
  },
];

@Injectable()
export class CountryOnboardingService {
  private readonly logger = new Logger(CountryOnboardingService.name);
  private cachedConfigs: CountryOnboardingConfig[] | null = null;
  private cacheExpiresAt = 0;

  constructor(private readonly hasuraSystemService: HasuraSystemService) {}

  invalidateCache(): void {
    this.cachedConfigs = null;
    this.cacheExpiresAt = 0;
  }

  async getAllConfigs(): Promise<CountryOnboardingConfig[]> {
    if (this.cachedConfigs && Date.now() < this.cacheExpiresAt) {
      return this.cachedConfigs;
    }

    const fullQuery = `
      query CountryOnboardingConfigsFull {
        country_onboarding_configs(order_by: { country_code: asc }) {
          country_code
          country_name
          country_aliases
          dial_code
          default_language
          timezone
          currency_decimals
          market_region
          payment_rail
          signup_otp_channel
          launch_status
          boost_enabled
          tax_mode
          tax_rate_percent
          diaspora_payer_enabled
          cash_at_pickup_enabled
          max_cash_order_amount
          signup_enabled
          postal_code_required
          verification_flow
          default_currency
        }
      }
    `;

    try {
      const result = await this.hasuraSystemService.executeQuery<{
        country_onboarding_configs: Array<Record<string, any>>;
      }>(fullQuery);
      const rows = result.country_onboarding_configs || [];
      if (rows.length === 0) return FALLBACK_CONFIGS;
      const mapped = rows.map((r) => this.mapRow(r));
      this.cachedConfigs = mapped;
      this.cacheExpiresAt = Date.now() + CACHE_TTL_MS;
      return mapped;
    } catch {
      // Fallback to base 5-column query if migration/metadata hasn't reloaded yet
      try {
        const baseResult = await this.hasuraSystemService.executeQuery<{
          country_onboarding_configs: Array<Record<string, any>>;
        }>(`
          query CountryOnboardingConfigs {
            country_onboarding_configs(order_by: { country_code: asc }) {
              country_code
              signup_enabled
              postal_code_required
              verification_flow
              default_currency
            }
          }
        `);
        const rows = baseResult.country_onboarding_configs || [];
        if (rows.length === 0) return FALLBACK_CONFIGS;
        const mapped = rows.map((r) => this.mapRow(r));
        this.cachedConfigs = mapped;
        this.cacheExpiresAt = Date.now() + CACHE_TTL_MS;
        return mapped;
      } catch (error: any) {
        this.logger.warn(
          `country_onboarding_configs unavailable, using fallback: ${error?.message}`
        );
        return FALLBACK_CONFIGS;
      }
    }
  }

  private mapRow(r: Record<string, any>): CountryOnboardingConfig {
    const code = String(r.country_code || '').trim().toUpperCase();
    const cur = String(r.default_currency || 'XAF').trim().toUpperCase();
    const isStripe =
      r.payment_rail === 'stripe' ||
      r.verification_flow === 'stripe_connect' ||
      STRIPE_CONNECT_COUNTRIES.has(code);
    return {
      countryCode: code,
      signupEnabled: Boolean(r.signup_enabled),
      postalCodeRequired: Boolean(r.postal_code_required),
      verificationFlow:
        r.verification_flow === 'stripe_connect'
          ? 'stripe_connect'
          : 'national_id',
      defaultCurrency: cur,
      countryName: r.country_name ?? null,
      countryAliases: Array.isArray(r.country_aliases) ? r.country_aliases : [],
      dialCode: r.dial_code ?? null,
      defaultLanguage: r.default_language === 'fr' ? 'fr' : 'en',
      timezone: r.timezone ?? 'UTC',
      currencyDecimals:
        r.currency_decimals != null
          ? Number(r.currency_decimals)
          : ZERO_DECIMAL_CURRENCIES.has(cur)
            ? 0
            : 2,
      marketRegion: r.market_region === 'africa' ? 'africa' : 'other',
      paymentRail:
        r.payment_rail === 'stripe' ||
        r.payment_rail === 'mobile_money' ||
        r.payment_rail === 'cash_only'
          ? r.payment_rail
          : isStripe
            ? 'stripe'
            : 'cash_only',
      signupOtpChannel:
        r.signup_otp_channel === 'sms' || r.signup_otp_channel === 'email'
          ? r.signup_otp_channel
          : r.market_region === 'africa'
            ? 'sms'
            : 'email',
      launchStatus:
        r.launch_status === 'preview' ||
        r.launch_status === 'live' ||
        r.launch_status === 'paused'
          ? r.launch_status
          : r.signup_enabled
            ? 'live'
            : 'paused',
      boostEnabled: Boolean(r.boost_enabled),
      taxMode:
        r.tax_mode === 'stripe_tax' ||
        r.tax_mode === 'fixed' ||
        r.tax_mode === 'none'
          ? r.tax_mode
          : 'none',
      taxRatePercent:
        r.tax_rate_percent != null ? Number(r.tax_rate_percent) : 0,
      diasporaPayerEnabled: Boolean(r.diaspora_payer_enabled),
      cashAtPickupEnabled:
        r.cash_at_pickup_enabled != null
          ? Boolean(r.cash_at_pickup_enabled)
          : !isStripe,
      maxCashOrderAmount:
        r.max_cash_order_amount != null
          ? Number(r.max_cash_order_amount)
          : null,
    };
  }

  async getConfigMap(): Promise<Map<string, CountryOnboardingConfig>> {
    const configs = await this.getAllConfigs();
    return new Map(configs.map((c) => [c.countryCode, c]));
  }

  async getSignupEnabledCodes(): Promise<string[]> {
    const configs = await this.getAllConfigs();
    return configs.filter((c) => c.signupEnabled).map((c) => c.countryCode);
  }

  async getConfigForCountry(
    countryCode: string
  ): Promise<CountryOnboardingConfig | null> {
    const code = countryCode.trim().toUpperCase();
    const map = await this.getConfigMap();
    return map.get(code) ?? null;
  }

  async isStripeRailCountry(countryCode: string): Promise<boolean> {
    const cfg = await this.getConfigForCountry(countryCode);
    return cfg?.paymentRail === 'stripe';
  }
}

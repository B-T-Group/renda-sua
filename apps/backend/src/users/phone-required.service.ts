import { HttpException, HttpStatus, Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { CountryOnboardingService } from '../locations/country-onboarding.service';
import type { StripeConfig } from '../config/configuration';

export type PhoneRequiredAction = 'purchase' | 'withdrawal';

const MESSAGES: Record<PhoneRequiredAction, { en: string; fr: string }> = {
  purchase: {
    en: 'Add a phone number to place your order.',
    fr: 'Ajoutez un numéro de téléphone pour passer votre commande.',
  },
  withdrawal: {
    en: 'Add a phone number to request a withdrawal.',
    fr: 'Ajoutez un numéro de téléphone pour demander un retrait.',
  },
};

export function phoneRequiredException(
  action: PhoneRequiredAction,
  acceptLanguage?: string | null
): HttpException {
  const fr = String(acceptLanguage || '').toLowerCase().startsWith('fr');
  const copy = MESSAGES[action];
  return new HttpException(
    {
      success: false,
      code: 'PHONE_NUMBER_REQUIRED',
      action,
      error: fr ? copy.fr : copy.en,
      message: fr ? copy.fr : copy.en,
      message_en: copy.en,
      message_fr: copy.fr,
    },
    HttpStatus.FORBIDDEN
  );
}

/** Enforce the purchase phone rule using the server-resolved payment source. */
export function assertOrderPurchasePhone(params: {
  paymentSource: string;
  profilePhone?: string | null;
  paymentPhone?: string | null;
  language?: string | null;
}): void {
  if (params.paymentSource !== 'mobile_payment') return;
  if (
    !String(params.profilePhone || '').trim() ||
    !String(params.paymentPhone || '').trim()
  ) {
    throw phoneRequiredException('purchase', params.language);
  }
}

@Injectable()
export class PhoneRequiredService {
  constructor(
    private readonly hasura: HasuraSystemService,
    private readonly configService: ConfigService,
    @Optional() private readonly countryOnboarding?: CountryOnboardingService
  ) {}

  /**
   * A mobile-money rail country has an active non-Stripe payment system and is
   * not on the Stripe rail. Cash-only countries (no active online rail) are not
   * mobile-money rail countries.
   */
  async isMobileMoneyRailCountry(countryCode?: string | null): Promise<boolean> {
    const code = String(countryCode || '').trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(code)) return false;
    const res = await this.hasura.executeQuery<{
      supported_payment_systems: Array<{ name?: string | null }>;
    }>(
      `query PhonePromptRail($country: bpchar!) {
        supported_payment_systems(
          where: { country: { _eq: $country }, active: { _eq: true } }
        ) { name }
      }`,
      { country: code }
    );
    const names = (res.supported_payment_systems || []).map((row) =>
      String(row.name || '').trim().toLowerCase()
    );
    const hasMobileMoney = names.some((name) => name && name !== 'stripe');
    if (!hasMobileMoney) return false;
    if (names.includes('stripe') && (await this.isStripeCountry(code))) {
      return false;
    }
    return true;
  }

  async shouldPromptAddPhoneAfterSocialSignup(
    countryCode: string | null | undefined,
    phoneNumber: string | null | undefined
  ): Promise<boolean> {
    if (String(phoneNumber || '').trim()) return false;
    try {
      return await this.isMobileMoneyRailCountry(countryCode);
    } catch {
      return false;
    }
  }

  async assertHasPhoneNumber(
    userId: string | undefined | null,
    action: PhoneRequiredAction,
    acceptLanguage?: string
  ): Promise<void> {
    if (!userId) return;
    const res = await this.hasura.executeQuery<{
      users_by_pk: { phone_number: string | null } | null;
    }>(
      `query PhoneRequiredUser($id: uuid!) {
        users_by_pk(id: $id) { phone_number }
      }`,
      { id: userId }
    );
    const phone = String(res.users_by_pk?.phone_number || '').trim();
    if (phone) return;
    throw phoneRequiredException(action, acceptLanguage);
  }

  private async isStripeCountry(code: string): Promise<boolean> {
    const enabled =
      this.configService.get<StripeConfig>('stripe')?.enabledCountries ?? [];
    if (enabled.includes(code)) return true;
    if (!this.countryOnboarding) return false;
    try {
      const cfg = await this.countryOnboarding.getConfigForCountry(code);
      return cfg?.paymentRail === 'stripe';
    } catch {
      return false;
    }
  }
}

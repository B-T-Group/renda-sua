import { roundToMinor } from '../commissions/money-rounding';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import { MobilePaymentsDatabaseService } from '../mobile-payments/mobile-payments-database.service';
import type { MobilePaymentTransaction } from '../mobile-payments/mobile-payments-database.service';
import { MobilePaymentsService } from '../mobile-payments/mobile-payments.service';
import type { MobilePaymentIntegrationProvider } from '../mobile-payments/mobile-payments.service';
import { GiveChangePayoutService } from '../mobile-payments/give-change-payout.service';
import { MerchantLifecycleService } from '../merchant-lifecycle/merchant-lifecycle.service';
import { PaymentRoutingService } from '../stripe-payments/payment-routing.service';
import {
  isSupportedMobileMoneyE164,
  normalizeToE164,
  parseE164Phone,
} from './phone-e164.util';
import type {
  MobileMoneyVerificationMethod,
  MobilePaymentPhoneVerificationStatus,
  ResolvedCheckoutPaymentPhone,
  UserMobilePaymentPhoneRow,
} from './mobile-payment-phones.types';
import { MobilePaymentPhoneSeedService } from './mobile-payment-phone-seed.service';

const XAF = 'XAF';
const XOF = 'XOF';
const VERIFICATION_AMOUNT = 150;
const VERIFICATION_PENDING_REUSE_MS = 15 * 60 * 1000;
const ID_DOC_NAMES = ['id_card', 'passport', 'driver_license'];
const VERIFICATION_METHOD_CONFIG_KEY = 'mobile_money_verification_method';
const DEFAULT_VERIFICATION_METHOD: MobileMoneyVerificationMethod = 'question';

@Injectable()
export class MobilePaymentPhonesService {
  private readonly logger = new Logger(MobilePaymentPhonesService.name);

  constructor(
    private readonly hasuraSystemService: HasuraSystemService,
    private readonly mobilePaymentsDatabaseService: MobilePaymentsDatabaseService,
    private readonly mobilePaymentsService: MobilePaymentsService,
    private readonly giveChangePayoutService: GiveChangePayoutService,
    private readonly merchantLifecycleService: MerchantLifecycleService,
    private readonly paymentRoutingService: PaymentRoutingService,
    private readonly mobilePaymentPhoneSeedService: MobilePaymentPhoneSeedService
  ) {}

  async listForUser(userId: string): Promise<UserMobilePaymentPhoneRow[]> {
    const res = await this.hasuraSystemService.executeQuery(
      `query ListPhones($userId: uuid!) {
        user_mobile_payment_phones(
          where: { user_id: { _eq: $userId } }
          order_by: [{ is_default: desc }, { created_at: desc }]
        ) {
          id user_id phone_e164 is_verified is_default verified_at
          last_verification_transaction_id created_at updated_at
          business_locations_aggregate {
            aggregate { count }
          }
          agents_aggregate {
            aggregate { count }
          }
        }
      }`,
      { userId }
    );
    const rows = res.user_mobile_payment_phones ?? [];
    return rows.map((row: any) => this.mapPhoneRow(row, true));
  }

  async getVerificationMethod(): Promise<MobileMoneyVerificationMethod> {
    try {
      const res = await this.hasuraSystemService.executeQuery(
        `query MobileMoneyVerificationMethod($key: String!) {
          application_configurations(
            where: {
              config_key: { _eq: $key }
              status: { _eq: "active" }
            }
            limit: 1
          ) { string_value }
        }`,
        { key: VERIFICATION_METHOD_CONFIG_KEY }
      );
      const value = res.application_configurations?.[0]?.string_value?.trim();
      if (value === 'transaction' || value === 'question') return value;
    } catch (error: any) {
      this.logger.warn(
        `getVerificationMethod: ${error?.message ?? String(error)}`
      );
    }
    return DEFAULT_VERIFICATION_METHOD;
  }

  async confirmVerification(
    userId: string,
    phoneId: string,
    businessLocationId?: string
  ): Promise<UserMobilePaymentPhoneRow> {
    const method = await this.getVerificationMethod();
    if (method !== 'question') {
      throw new BadRequestException(
        'Question-based verification is not enabled'
      );
    }
    const phone = await this.getByIdForUser(userId, phoneId);
    await this.assertMobileMoneyRail(userId);
    if (businessLocationId) {
      await this.assertBusinessLocationOwnership(userId, businessLocationId);
    }
    if (!phone.is_verified) {
      await this.markVerified(phoneId, null);
    }
    return this.finishVerifiedPhoneLinkAndRelease(
      userId,
      phone,
      businessLocationId
    );
  }

  /**
   * After a verified registry phone is attached to a location (Getting Paid
   * PATCH, second store, already-verified confirm), pay out any earnings that
   * were held while the location had no confirmed payout number.
   */
  async releaseHeldPayoutsForLinkedPhone(
    userId: string,
    phoneId: string
  ): Promise<void> {
    const phone = await this.fetchPhoneForUser(userId, phoneId);
    if (!phone?.is_verified) return;
    try {
      await this.releaseHeldLocationPayoutsForUser(userId, phone);
    } catch (error: any) {
      this.logger.error(
        `releaseHeldPayoutsForLinkedPhone: ${error?.message ?? String(error)}`
      );
    }
  }

  private async finishVerifiedPhoneLinkAndRelease(
    userId: string,
    phone: UserMobilePaymentPhoneRow,
    businessLocationId?: string
  ): Promise<UserMobilePaymentPhoneRow> {
    const verifiedPhone: UserMobilePaymentPhoneRow = {
      ...phone,
      is_verified: true,
    };
    if (businessLocationId) {
      await this.linkPhoneToLocation(businessLocationId, verifiedPhone);
    }
    try {
      if (!phone.is_verified) {
        await this.activateAfterVerification(userId);
      }
      await this.releaseHeldLocationPayoutsForUser(userId, verifiedPhone);
    } catch (error: any) {
      this.logger.error(
        `confirmVerification activateAfterVerification: ${error?.message ?? String(error)}`
      );
    }
    return this.getByIdForUser(userId, phone.id);
  }

  async getByIdForUser(
    userId: string,
    phoneId: string
  ): Promise<UserMobilePaymentPhoneRow> {
    const row = await this.fetchPhoneForUser(userId, phoneId);
    if (!row) throw new NotFoundException('Mobile payment phone not found');
    return row;
  }

  async createForUser(
    userId: string,
    countryCode: string,
    phoneNumber: string,
    setAsDefault = false
  ): Promise<UserMobilePaymentPhoneRow> {
    const phoneE164 = this.requireE164(countryCode, phoneNumber);
    await this.assertMobileMoneyRail(userId);
    this.assertProviderSupports(phoneE164);
    const existing = await this.findByUserAndE164(userId, phoneE164);
    if (existing) {
      if (setAsDefault) return this.setDefaultForUser(userId, existing.id);
      return existing;
    }
    const res = await this.hasuraSystemService.executeMutation(
      `mutation InsertPhone($row: user_mobile_payment_phones_insert_input!) {
        insert_user_mobile_payment_phones_one(object: $row) {
          id user_id phone_e164 is_verified is_default verified_at
          last_verification_transaction_id created_at updated_at
        }
      }`,
      {
        row: {
          user_id: userId,
          phone_e164: phoneE164,
          is_verified: false,
          is_default: false,
        },
      }
    );
    const created = this.mapPhoneRow(res.insert_user_mobile_payment_phones_one);
    if (setAsDefault) return this.setDefaultForUser(userId, created.id);
    return created;
  }

  async setDefaultForUser(
    userId: string,
    phoneId: string
  ): Promise<UserMobilePaymentPhoneRow> {
    await this.getByIdForUser(userId, phoneId);
    await this.clearDefaultForUser(userId);
    const res = await this.hasuraSystemService.executeMutation(
      `mutation SetDefaultPhone($id: uuid!) {
        update_user_mobile_payment_phones_by_pk(
          pk_columns: { id: $id }
          _set: { is_default: true }
        ) {
          id user_id phone_e164 is_verified is_default verified_at
          last_verification_transaction_id created_at updated_at
        }
      }`,
      { id: phoneId }
    );
    return this.mapPhoneRow(res.update_user_mobile_payment_phones_by_pk);
  }

  /**
   * Ensure a registry row from the profile phone and mark it default when MoMo-capable.
   */
  async linkProfilePhone(
    userId: string
  ): Promise<{ phone: UserMobilePaymentPhoneRow | null; reason?: string }> {
    const userRes = await this.hasuraSystemService.executeQuery(
      `query UserProfilePhone($id: uuid!) {
        users_by_pk(id: $id) { phone_number country }
      }`,
      { id: userId }
    );
    const profilePhone = userRes.users_by_pk?.phone_number?.trim() ?? '';
    if (!profilePhone) {
      return { phone: null, reason: 'PROFILE_PHONE_MISSING' };
    }
    const country = userRes.users_by_pk?.country ?? null;
    const seeded = await this.ensureFromContactPhone(
      userId,
      country,
      profilePhone
    );
    if (!seeded) {
      return { phone: null, reason: 'PROFILE_PHONE_NOT_MOBILE_MONEY' };
    }
    const phone = await this.setDefaultForUser(userId, seeded.id);
    return { phone };
  }

  /**
   * Resolve which MoMo number to charge: explicit registry id, then default, then profile.
   */
  async resolveCheckoutPaymentPhone(params: {
    userId: string;
    mobilePaymentPhoneId?: string | null;
    profilePhone?: string | null;
    profileCountry?: string | null;
    linkProfileIfNeeded?: boolean;
  }): Promise<ResolvedCheckoutPaymentPhone> {
    const {
      userId,
      mobilePaymentPhoneId,
      profilePhone,
      profileCountry,
      linkProfileIfNeeded = true,
    } = params;

    if (mobilePaymentPhoneId) {
      const linked = await this.getByIdForUser(userId, mobilePaymentPhoneId);
      await this.setDefaultForUser(userId, linked.id);
      return {
        phoneE164: linked.phone_e164,
        phoneId: linked.id,
        source: 'registry',
      };
    }

    const defaultPhone = await this.findDefaultForUser(userId);
    if (defaultPhone) {
      return {
        phoneE164: defaultPhone.phone_e164,
        phoneId: defaultPhone.id,
        source: 'registry',
      };
    }

    const trimmedProfile = profilePhone?.trim() || '';
    if (!trimmedProfile) {
      return { phoneE164: null, phoneId: null, source: 'none' };
    }

    if (linkProfileIfNeeded) {
      const seeded = await this.ensureFromContactPhone(
        userId,
        profileCountry,
        trimmedProfile
      );
      if (seeded) {
        const phone = await this.setDefaultForUser(userId, seeded.id);
        return {
          phoneE164: phone.phone_e164,
          phoneId: phone.id,
          source: 'registry',
        };
      }
    }

    return {
      phoneE164: trimmedProfile,
      phoneId: null,
      source: 'profile',
    };
  }

  ensureFromContactPhone(
    userId: string,
    countryCode: string | undefined | null,
    phoneRaw: string | undefined | null
  ): Promise<UserMobilePaymentPhoneRow | null> {
    return this.mobilePaymentPhoneSeedService.ensureFromContactPhone(
      userId,
      countryCode,
      phoneRaw
    );
  }

  linkPhoneToLocation(
    locationId: string,
    phone: UserMobilePaymentPhoneRow
  ): Promise<void> {
    return this.mobilePaymentPhoneSeedService.linkPhoneToLocation(
      locationId,
      phone
    );
  }

  ensureAndLinkContactPhoneToLocation(
    userId: string,
    locationId: string,
    countryCode: string | undefined | null,
    phoneRaw?: string | null
  ): Promise<void> {
    return this.mobilePaymentPhoneSeedService.ensureAndLinkContactPhoneToLocation(
      userId,
      locationId,
      countryCode,
      phoneRaw
    );
  }

  async updateForUser(
    userId: string,
    phoneId: string,
    countryCode: string,
    phoneNumber: string
  ): Promise<UserMobilePaymentPhoneRow> {
    await this.getByIdForUser(userId, phoneId);
    const phoneE164 = this.requireE164(countryCode, phoneNumber);
    this.assertProviderSupports(phoneE164);
    const duplicate = await this.findByUserAndE164(userId, phoneE164);
    if (duplicate && duplicate.id !== phoneId) {
      throw new ConflictException('This phone number already exists on your account');
    }
    const res = await this.hasuraSystemService.executeMutation(
      `mutation UpdatePhone($id: uuid!, $phone: String!) {
        update_user_mobile_payment_phones_by_pk(
          pk_columns: { id: $id }
          _set: {
            phone_e164: $phone
            is_verified: false
            verified_at: null
            last_verification_transaction_id: null
          }
        ) {
          id user_id phone_e164 is_verified is_default verified_at
          last_verification_transaction_id created_at updated_at
        }
      }`,
      { id: phoneId, phone: phoneE164 }
    );
    await this.syncLocationPhonesFromRegistry(phoneId, phoneE164);
    await this.onVerificationLost(userId);
    return this.mapPhoneRow(res.update_user_mobile_payment_phones_by_pk);
  }

  /**
   * Unlink this phone from all locations and the agent profile, then delete.
   * Management-screen delete only — location UI should unlink via location PATCH.
   */
  async deleteForUser(userId: string, phoneId: string): Promise<void> {
    await this.getByIdForUser(userId, phoneId);
    await this.unlinkPhoneEverywhere(userId, phoneId);
    await this.hasuraSystemService.executeMutation(
      `mutation DeletePhone($id: uuid!) {
        delete_user_mobile_payment_phones_by_pk(id: $id) { id }
      }`,
      { id: phoneId }
    );
  }

  private async unlinkPhoneEverywhere(
    userId: string,
    phoneId: string
  ): Promise<void> {
    await this.hasuraSystemService.executeMutation(
      `mutation UnlinkLocPhones($phoneId: uuid!) {
        update_business_locations(
          where: { mobile_payment_phone_id: { _eq: $phoneId } }
          _set: { mobile_payment_phone_id: null, phone: null }
        ) { affected_rows }
      }`,
      { phoneId }
    );
    await this.hasuraSystemService.executeMutation(
      `mutation UnlinkAgentPhone($userId: uuid!, $phoneId: uuid!) {
        update_agents(
          where: {
            user_id: { _eq: $userId }
            mobile_payment_phone_id: { _eq: $phoneId }
          }
          _set: { mobile_payment_phone_id: null }
        ) { affected_rows }
      }`,
      { userId, phoneId }
    );
    await this.maybeUnverifyAgent(userId);
  }

  async initiateVerification(
    userId: string,
    phoneId: string
  ): Promise<{
    transactionId: string;
    providerTransactionId?: string;
    provider?: string;
    message?: string;
  }> {
    const method = await this.getVerificationMethod();
    if (method !== 'transaction') {
      throw new BadRequestException(
        'Transaction-based verification is not enabled'
      );
    }
    const phone = await this.getByIdForUser(userId, phoneId);
    if (phone.is_verified) {
      throw new BadRequestException('Phone number is already verified');
    }
    if (phone.last_verification_transaction_id) {
      const existingTx =
        await this.mobilePaymentsDatabaseService.getTransactionById(
          phone.last_verification_transaction_id
        );
      if (existingTx?.payment_entity === 'phone_verification') {
        if (
          existingTx.status === 'pending' &&
          this.isRecentVerificationPendingTx(existingTx)
        ) {
          return {
            transactionId: existingTx.id,
            providerTransactionId: existingTx.transaction_id ?? undefined,
            provider: existingTx.provider ?? undefined,
            message: 'Verification payment already in progress',
          };
        }
        if (existingTx.status === 'success') {
          await this.completeVerificationFromTransaction(phoneId, existingTx.id);
          const refreshed = await this.getByIdForUser(userId, phoneId);
          if (refreshed.is_verified) {
            throw new BadRequestException('Phone number is already verified');
          }
          return {
            transactionId: existingTx.id,
            providerTransactionId: existingTx.transaction_id ?? undefined,
            provider: existingTx.provider ?? undefined,
            message: 'Verification payment received; finishing setup',
          };
        }
      }
    }
    await this.assertMobileMoneyRail(userId);
    const { provider, currency, iso } = await this.verificationRoute(
      phone.phone_e164
    );
    if (iso === 'TG' && provider !== 'fedapay') {
      throw new BadRequestException(
        'Mobile money verification is not available in Togo yet'
      );
    }
    const hqAccount = await this.resolveHqAccount(currency);
    const reference = this.generateReference();
    const callbackBase = process.env.API_BASE_URL || 'http://localhost:3000';
    const callbackUrl = `${callbackBase}/mobile-payments/callback/${callbackPath(
      provider
    )}`;
    const tx = await this.mobilePaymentsDatabaseService.createTransaction({
      reference,
      amount: VERIFICATION_AMOUNT,
      currency,
      description: `Phone verification ${phone.phone_e164}`,
      provider,
      payment_method: 'mobile_money',
      customer_phone: phone.phone_e164,
      account_id: hqAccount.id,
      transaction_type: 'PAYMENT',
      payment_entity: 'phone_verification',
      entity_id: phoneId,
    });
    const paymentResponse = await this.mobilePaymentsService.initiatePayment(
      {
        amount: VERIFICATION_AMOUNT,
        currency,
        description: `Verify ${phone.phone_e164}`,
        customerPhone: phone.phone_e164,
        provider,
        ownerCharge: 'MERCHANT',
        transactionType: 'PAYMENT',
        callbackUrl,
      },
      reference
    );
    if (paymentResponse.success && paymentResponse.transactionId) {
      await this.mobilePaymentsDatabaseService.updateTransaction(tx.id, {
        transaction_id: paymentResponse.transactionId,
      });
      // G2: Schedule mock callback AFTER persisting transaction_id
      if (paymentResponse.transactionId.startsWith('mock-')) {
        await this.mobilePaymentsService.scheduleMockCallback(
          paymentResponse.transactionId,
          reference
        );
      }
    } else {
      await this.mobilePaymentsDatabaseService.updateTransaction(tx.id, {
        status: 'failed',
        error_message: paymentResponse.message,
        error_code: paymentResponse.errorCode,
      });
      throw new BadRequestException(
        paymentResponse.message || 'Failed to initiate verification payment'
      );
    }
    await this.hasuraSystemService.executeMutation(
      `mutation LinkTx($id: uuid!, $txId: uuid!) {
        update_user_mobile_payment_phones_by_pk(
          pk_columns: { id: $id }
          _set: { last_verification_transaction_id: $txId }
        ) { id }
      }`,
      { id: phoneId, txId: tx.id }
    );
    return {
      transactionId: tx.id,
      providerTransactionId: paymentResponse.transactionId,
      provider: paymentResponse.provider ?? provider,
      message: paymentResponse.message,
    };
  }

  async getVerificationStatus(
    userId: string,
    phoneId: string
  ): Promise<MobilePaymentPhoneVerificationStatus> {
    const phone = await this.getByIdForUser(userId, phoneId);
    let pendingTransaction = null;
    if (phone.last_verification_transaction_id) {
      const tx = await this.mobilePaymentsDatabaseService.getTransactionById(
        phone.last_verification_transaction_id
      );
      if (tx) {
        pendingTransaction = {
          id: tx.id,
          status: tx.status,
          reference: tx.reference,
        };
      }
    }
    return { phone, pendingTransaction };
  }

  async attachAgentPhone(userId: string, phoneId: string): Promise<void> {
    const phone = await this.getByIdForUser(userId, phoneId);
    await this.hasuraSystemService.executeMutation(
      `mutation AttachAgent($userId: uuid!, $phoneId: uuid!) {
        update_agents(
          where: { user_id: { _eq: $userId } }
          _set: { mobile_payment_phone_id: $phoneId }
        ) { affected_rows }
      }`,
      { userId, phoneId }
    );
    if (phone.is_verified) {
      await this.maybeVerifyAgent(userId);
    } else {
      await this.maybeUnverifyAgent(userId);
    }
  }

  async hasVerifiedPhoneForUser(userId: string): Promise<boolean> {
    const res = await this.hasuraSystemService.executeQuery(
      `query HasVerified($userId: uuid!) {
        user_mobile_payment_phones(
          where: { user_id: { _eq: $userId }, is_verified: { _eq: true } }
          limit: 1
        ) { id }
      }`,
      { userId }
    );
    return (res.user_mobile_payment_phones?.length ?? 0) > 0;
  }

  async getBusinessPhoneVerificationStep(userId: string, businessId: string) {
    const [res, stripeCountries] = await Promise.all([
      this.hasuraSystemService.executeQuery(
        `query LocPhones($businessId: uuid!) {
          business_locations(
            where: { business_id: { _eq: $businessId }, is_active: { _eq: true } }
          ) {
            id
            mobile_payment_phone_id
            mobile_payment_phone { is_verified }
            address { country }
            business_inventory_aggregate(
              where: { is_active: { _eq: true } }
            ) {
              aggregate { count }
            }
            rental_location_listings_aggregate(
              where: {
                is_active: { _eq: true }
                deleted_at: { _is_null: true }
              }
            ) {
              aggregate { count }
            }
          }
        }`,
        { businessId }
      ),
      this.fetchStripeEnabledCountries(),
    ]);
    const locations = (res.business_locations ?? []) as Array<{
      id: string;
      mobile_payment_phone?: { is_verified?: boolean } | null;
      address?: { country?: string | null } | null;
      business_inventory_aggregate?: { aggregate?: { count?: number } | null };
      rental_location_listings_aggregate?: {
        aggregate?: { count?: number } | null;
      };
    }>;
    const momoLocations = locations.filter((loc) => {
      const country = loc.address?.country?.trim().toUpperCase();
      return !country || !stripeCountries.includes(country);
    });
    const verifiedCount = momoLocations.filter(
      (l) => l.mobile_payment_phone?.is_verified === true
    ).length;
    const needing = momoLocations.filter(
      (l) => !l.mobile_payment_phone?.is_verified
    );
    const locationsWithItemsNeedingPhone = needing.filter((l) => {
      const inventoryCount =
        l.business_inventory_aggregate?.aggregate?.count ?? 0;
      const rentalCount =
        l.rental_location_listings_aggregate?.aggregate?.count ?? 0;
      return inventoryCount > 0 || rentalCount > 0;
    }).length;
    return {
      // All MoMo active locations must have a confirmed linked phone.
      complete: momoLocations.length > 0 && needing.length === 0,
      hasVerifiedPhone: verifiedCount > 0,
      locationCountNeedingPhone: needing.length,
      locationsWithItemsNeedingPhone,
      totalActiveLocations: momoLocations.length,
    };
  }

  private async fetchStripeEnabledCountries(): Promise<string[]> {
    const res = await this.hasuraSystemService.executeQuery(
      `query StripeCountries {
        supported_payment_systems(
          where: { name: { _eq: "stripe" }, active: { _eq: true } }
        ) { country }
      }`
    );
    return (res.supported_payment_systems ?? [])
      .map((row: { country?: string }) =>
        String(row.country ?? '').trim().toUpperCase()
      )
      .filter(Boolean);
  }

  async completeVerificationFromTransaction(
    phoneId: string,
    paymentTransactionId: string
  ): Promise<void> {
    const phone = await this.fetchPhoneById(phoneId);
    if (!phone) {
      this.logger.warn(`Phone verification tx for missing phone ${phoneId}`);
      return;
    }
    if (
      !phone.last_verification_transaction_id ||
      phone.last_verification_transaction_id !== paymentTransactionId
    ) {
      this.logger.warn(
        `Stale phone verification callback for ${phoneId}: tx ${paymentTransactionId} is not current pending verification`
      );
      await this.refundSupersededVerificationIfSuccessful(
        phone,
        paymentTransactionId
      );
      return;
    }
    const tx =
      await this.mobilePaymentsDatabaseService.getTransactionById(
        paymentTransactionId
      );
    if (!tx || tx.payment_entity !== 'phone_verification') {
      this.logger.warn(
        `Phone verification callback tx ${paymentTransactionId} missing or wrong entity`
      );
      return;
    }
    if (
      tx.customer_phone?.trim() &&
      tx.customer_phone.trim() !== phone.phone_e164
    ) {
      this.logger.warn(
        `Phone verification callback tx ${paymentTransactionId} customer_phone does not match registry ${phone.phone_e164}`
      );
      return;
    }
    if (!phone.is_verified) {
      await this.markVerified(phoneId, phone.last_verification_transaction_id);
    }
    await this.settleVerifiedPhone({ ...phone, is_verified: true });
  }

  /**
   * Refund the verification charge and activate the account, attempting both
   * even when one fails: a refund error must not leave the account
   * unactivated, and an activation error must not strand the customer's
   * verification charge. Both steps are idempotent, so a callback replay
   * recovers whichever half did not succeed.
   */
  private async settleVerifiedPhone(
    phone: UserMobilePaymentPhoneRow
  ): Promise<void> {
    const failures: string[] = [];
    try {
      await this.refundVerificationIfNeeded(phone);
    } catch (error: any) {
      failures.push(`refund: ${error?.message || error}`);
    }
    try {
      await this.activateAfterVerification(phone.user_id);
      await this.releaseHeldLocationPayoutsForUser(phone.user_id, phone);
    } catch (error: any) {
      failures.push(`activation: ${error?.message || error}`);
    }
    if (failures.length > 0) {
      throw new Error(
        `Phone ${phone.id} verified but follow-up failed — ${failures.join('; ')}`
      );
    }
  }

  private async activateAfterVerification(userId: string): Promise<void> {
    const businessId =
      await this.merchantLifecycleService.getBusinessIdForUser(userId);
    if (businessId) {
      // Business active = signed agreement. Phone confirmation releases held payouts.
      return;
    }
    await this.maybeVerifyAgent(userId);
  }

  private async releaseHeldLocationPayoutsForUser(
    userId: string,
    phone: UserMobilePaymentPhoneRow
  ): Promise<void> {
    const businessId =
      await this.merchantLifecycleService.getBusinessIdForUser(userId);
    if (!businessId) return;
    await this.releaseHeldLocationPayouts(userId, businessId, phone);
  }

  private async assertBusinessLocationOwnership(
    userId: string,
    locationId: string
  ): Promise<void> {
    const businessId =
      await this.merchantLifecycleService.getBusinessIdForUser(userId);
    if (!businessId) {
      throw new ForbiddenException('Business location not owned by user');
    }
    const res = await this.hasuraSystemService.executeQuery<{
      business_locations_by_pk?: { id: string; business_id: string } | null;
    }>(
      `query AssertLocOwner($id: uuid!) {
        business_locations_by_pk(id: $id) { id business_id }
      }`,
      { id: locationId }
    );
    if (res.business_locations_by_pk?.business_id !== businessId) {
      throw new ForbiddenException('Business location not owned by user');
    }
  }

  /**
   * Release earnings held in location wallets while the Mobile Money payout phone
   * was unconfirmed. Best-effort per account; any provider error leaves funds safe
   * in the wallet.
   */
  private async releaseHeldLocationPayouts(
    userId: string,
    businessId: string,
    phone: UserMobilePaymentPhoneRow
  ): Promise<void> {
    const locRes = await this.hasuraSystemService.executeQuery<{
      business_locations?: Array<{
        id: string;
        auto_withdraw_commissions?: boolean | null;
      }>;
    }>(
      `query VerifiedPhoneLocations($businessId: uuid!, $phoneId: uuid!) {
        business_locations(
          where: {
            business_id: { _eq: $businessId }
            is_active: { _eq: true }
            mobile_payment_phone_id: { _eq: $phoneId }
          }
        ) {
          id
          auto_withdraw_commissions
        }
      }`,
      { businessId, phoneId: phone.id }
    );
    const locations = (locRes.business_locations ?? []).filter(
      (loc) => loc.auto_withdraw_commissions !== false
    );
    if (locations.length === 0) return;

    const locationIds = locations.map((l) => l.id);
    const acctRes = await this.hasuraSystemService.executeQuery<{
      accounts?: Array<{
        id: string;
        currency: string;
        available_balance: number | string;
        business_location_id: string | null;
      }>;
    }>(
      `query HeldLocationAccounts($userId: uuid!, $locationIds: [uuid!]!) {
        accounts(
          where: {
            user_id: { _eq: $userId }
            business_location_id: { _in: $locationIds }
            available_balance: { _gt: 0 }
          }
        ) {
          id
          currency
          available_balance
          business_location_id
        }
      }`,
      { userId, locationIds }
    );

    for (const acct of acctRes.accounts ?? []) {
      const amount = roundToMinor(Number(acct.available_balance), acct.currency);
      if (!(amount > 0)) continue;
      try {
        await this.giveChangePayoutService.executeGiveChangePayout(
          {
            amount,
            currency: acct.currency,
            description: 'Payout release after Mobile Money confirmation',
            customerPhone: phone.phone_e164,
            accountId: acct.id,
            mtnUserId: userId,
            withdrawalMemoPrefix: 'Auto payout',
          },
          { throwOnWithdrawalFailure: false }
        );
      } catch (error: any) {
        this.logger.warn(
          `releaseHeldLocationPayouts account=${acct.id}: ${error?.message ?? String(error)}`
        );
      }
    }
  }

  async onVerificationLost(userId: string): Promise<void> {
    const businessId =
      await this.merchantLifecycleService.getBusinessIdForUser(userId);
    if (businessId) {
      return;
    }
    await this.maybeUnverifyAgent(userId);
  }

  private async maybeVerifyAgent(userId: string): Promise<void> {
    const approved = await this.userHasApprovedId(userId);
    if (!approved) return;
    const hasVerified = await this.agentHasVerifiedPhone(userId);
    if (!hasVerified) return;
    await this.hasuraSystemService.executeMutation(
      `mutation VerifyAgent($userId: uuid!) {
        update_agents(
          where: { user_id: { _eq: $userId } }
          _set: { is_verified: true }
        ) { affected_rows }
      }`,
      { userId }
    );
  }

  private async maybeUnverifyAgent(userId: string): Promise<void> {
    const rail = await this.paymentRoutingService.resolveRailForUser(userId);
    if (rail === 'stripe') return;
    const hasVerified = await this.agentHasVerifiedPhone(userId);
    if (hasVerified) return;
    await this.hasuraSystemService.executeMutation(
      `mutation UnverifyAgent($userId: uuid!) {
        update_agents(
          where: { user_id: { _eq: $userId } }
          _set: { is_verified: false }
        ) { affected_rows }
      }`,
      { userId }
    );
  }

  private isRecentVerificationPendingTx(
    tx: MobilePaymentTransaction
  ): boolean {
    const ageMs = Date.now() - new Date(tx.created_at).getTime();
    return ageMs >= 0 && ageMs < VERIFICATION_PENDING_REUSE_MS;
  }

  private async refundVerificationIfNeeded(
    phone: UserMobilePaymentPhoneRow
  ): Promise<void> {
    const txId = phone.last_verification_transaction_id;
    if (!txId) return;
    await this.refundVerificationTransaction(phone.phone_e164, txId);
  }

  private async refundSupersededVerificationIfSuccessful(
    phone: UserMobilePaymentPhoneRow,
    paymentTransactionId: string
  ): Promise<void> {
    const tx =
      await this.mobilePaymentsDatabaseService.getTransactionById(
        paymentTransactionId
      );
    if (
      !tx ||
      tx.payment_entity !== 'phone_verification' ||
      tx.status !== 'success'
    ) {
      return;
    }
    if (
      tx.customer_phone?.trim() &&
      tx.customer_phone.trim() !== phone.phone_e164
    ) {
      return;
    }
    await this.refundVerificationTransaction(phone.phone_e164, paymentTransactionId);
  }

  private async refundVerificationTransaction(
    phoneE164: string,
    verificationTxId: string
  ): Promise<void> {
    const existingRefund = await this.findRefundForVerification(
      verificationTxId,
      phoneE164
    );
    if (existingRefund) return;
    const { provider, currency } = await this.refundRoute(
      phoneE164,
      verificationTxId
    );
    const hqAccount = await this.resolveHqAccount(currency);
    await this.giveChangePayoutService.executeGiveChangePayout(
      {
        amount: VERIFICATION_AMOUNT,
        currency,
        description: `Phone verification refund ${phoneE164}`,
        customerPhone: phoneE164,
        accountId: hqAccount.id,
        provider: provider as 'mypvit' | 'freemopay' | 'fedapay',
        entityId: verificationTxId,
      },
      { throwOnWithdrawalFailure: false }
    );
  }

  private async findRefundForVerification(
    verificationTxId: string,
    phoneE164: string
  ): Promise<boolean> {
    const res = await this.hasuraSystemService.executeQuery(
      // entity_id and status are text columns on mobile_payment_transactions;
      // only transaction_type is a Postgres enum.
      `query RefundTx($entityId: String!, $desc: String!) {
        mobile_payment_transactions(
          where: {
            transaction_type: { _eq: GIVE_CHANGE }
            entity_id: { _eq: $entityId }
            description: { _eq: $desc }
            status: { _in: ["success", "pending"] }
          }
          limit: 1
        ) { id }
      }`,
      {
        entityId: verificationTxId,
        desc: `Phone verification refund ${phoneE164}`,
      }
    );
    return (res.mobile_payment_transactions?.length ?? 0) > 0;
  }

  private async markVerified(
    phoneId: string,
    txId: string | null
  ): Promise<void> {
    await this.hasuraSystemService.executeMutation(
      `mutation MarkVerified($id: uuid!, $txId: uuid, $at: timestamptz!) {
        update_user_mobile_payment_phones_by_pk(
          pk_columns: { id: $id }
          _set: {
            is_verified: true
            verified_at: $at
            last_verification_transaction_id: $txId
          }
        ) { id }
      }`,
      { id: phoneId, txId, at: new Date().toISOString() }
    );
    await this.syncLocationPhonesFromRegistry(phoneId);
  }

  private async syncLocationPhonesFromRegistry(
    phoneId: string,
    phoneE164?: string
  ): Promise<void> {
    let e164 = phoneE164;
    if (!e164) {
      const row = await this.fetchPhoneById(phoneId);
      e164 = row?.phone_e164;
    }
    if (!e164) return;
    await this.hasuraSystemService.executeMutation(
      `mutation SyncLocPhone($phoneId: uuid!, $phone: String!) {
        update_business_locations(
          where: { mobile_payment_phone_id: { _eq: $phoneId } }
          _set: { phone: $phone }
        ) { affected_rows }
      }`,
      { phoneId, phone: e164 }
    );
  }

  private async agentHasVerifiedPhone(userId: string): Promise<boolean> {
    const res = await this.hasuraSystemService.executeQuery(
      `query AgentPhone($userId: uuid!) {
        agents(where: { user_id: { _eq: $userId } }, limit: 1) {
          mobile_payment_phone { is_verified }
        }
      }`,
      { userId }
    );
    return res.agents?.[0]?.mobile_payment_phone?.is_verified === true;
  }

  private async userHasApprovedId(userId: string): Promise<boolean> {
    const res = await this.hasuraSystemService.executeQuery(
      `query IdApproved($userId: uuid!, $names: [String!]) {
        user_uploads(
          where: {
            user_id: { _eq: $userId }
            is_approved: { _eq: true }
            document_type: { name: { _in: $names } }
          }
          limit: 1
        ) { id }
      }`,
      { userId, names: ID_DOC_NAMES }
    );
    return (res.user_uploads?.length ?? 0) > 0;
  }

  private async fetchPhoneForUser(
    userId: string,
    phoneId: string
  ): Promise<UserMobilePaymentPhoneRow | null> {
    const res = await this.hasuraSystemService.executeQuery(
      `query Phone($id: uuid!, $userId: uuid!) {
        user_mobile_payment_phones(
          where: { id: { _eq: $id }, user_id: { _eq: $userId } }
          limit: 1
        ) {
          id user_id phone_e164 is_verified is_default verified_at
          last_verification_transaction_id created_at updated_at
        }
      }`,
      { id: phoneId, userId }
    );
    const row = res.user_mobile_payment_phones?.[0];
    return row ? this.mapPhoneRow(row) : null;
  }

  private async fetchPhoneById(
    phoneId: string
  ): Promise<UserMobilePaymentPhoneRow | null> {
    const res = await this.hasuraSystemService.executeQuery(
      `query PhoneById($id: uuid!) {
        user_mobile_payment_phones_by_pk(id: $id) {
          id user_id phone_e164 is_verified is_default verified_at
          last_verification_transaction_id created_at updated_at
        }
      }`,
      { id: phoneId }
    );
    const row = res.user_mobile_payment_phones_by_pk;
    return row ? this.mapPhoneRow(row) : null;
  }

  private async findByUserAndE164(
    userId: string,
    phoneE164: string
  ): Promise<UserMobilePaymentPhoneRow | null> {
    const res = await this.hasuraSystemService.executeQuery(
      `query FindPhone($userId: uuid!, $phone: String!) {
        user_mobile_payment_phones(
          where: { user_id: { _eq: $userId }, phone_e164: { _eq: $phone } }
          limit: 1
        ) {
          id user_id phone_e164 is_verified is_default verified_at
          last_verification_transaction_id created_at updated_at
        }
      }`,
      { userId, phone: phoneE164 }
    );
    const row = res.user_mobile_payment_phones?.[0];
    return row ? this.mapPhoneRow(row) : null;
  }

  private async findDefaultForUser(
    userId: string
  ): Promise<UserMobilePaymentPhoneRow | null> {
    const defaultRes = await this.hasuraSystemService.executeQuery(
      `query DefaultPhone($userId: uuid!) {
        user_mobile_payment_phones(
          where: { user_id: { _eq: $userId }, is_default: { _eq: true } }
          limit: 1
        ) {
          id user_id phone_e164 is_verified is_default verified_at
          last_verification_transaction_id created_at updated_at
        }
      }`,
      { userId }
    );
    const defaultRow = defaultRes.user_mobile_payment_phones?.[0];
    if (defaultRow) return this.mapPhoneRow(defaultRow);

    const fallbackRes = await this.hasuraSystemService.executeQuery(
      `query FallbackPhone($userId: uuid!) {
        user_mobile_payment_phones(
          where: { user_id: { _eq: $userId } }
          order_by: [{ is_verified: desc }, { created_at: asc }]
          limit: 1
        ) {
          id user_id phone_e164 is_verified is_default verified_at
          last_verification_transaction_id created_at updated_at
        }
      }`,
      { userId }
    );
    const fallback = fallbackRes.user_mobile_payment_phones?.[0];
    if (!fallback) return null;
    return this.setDefaultForUser(userId, fallback.id);
  }

  private async clearDefaultForUser(userId: string): Promise<void> {
    await this.hasuraSystemService.executeMutation(
      `mutation ClearDefaultPhones($userId: uuid!) {
        update_user_mobile_payment_phones(
          where: { user_id: { _eq: $userId }, is_default: { _eq: true } }
          _set: { is_default: false }
        ) { affected_rows }
      }`,
      { userId }
    );
  }

  private mapPhoneRow(
    row: any,
    withUsage = false
  ): UserMobilePaymentPhoneRow {
    const mapped: UserMobilePaymentPhoneRow = {
      id: row.id,
      user_id: row.user_id,
      phone_e164: row.phone_e164,
      is_verified: row.is_verified === true,
      is_default: row.is_default === true,
      verified_at: row.verified_at ?? null,
      last_verification_transaction_id:
        row.last_verification_transaction_id ?? null,
      created_at: row.created_at,
      updated_at: row.updated_at,
    };
    if (withUsage) {
      mapped.locationCount =
        row.business_locations_aggregate?.aggregate?.count ?? 0;
      mapped.linkedToAgent =
        (row.agents_aggregate?.aggregate?.count ?? 0) > 0;
    }
    return mapped;
  }

  private requireE164(countryCode: string, phoneNumber: string): string {
    const e164 = normalizeToE164(countryCode, phoneNumber);
    if (!e164 || !isSupportedMobileMoneyE164(e164)) {
      throw new BadRequestException(
        'Unsupported phone number. Mobile money verification is available for Cameroon (+237), Gabon (+241) and Togo (+228).'
      );
    }
    return e164;
  }

  private assertProviderSupports(phoneE164: string): void {
    try {
      this.mobilePaymentsService.getProvider(phoneE164);
    } catch {
      throw new BadRequestException('Phone prefix is not supported for mobile money');
    }
  }

  private async assertMobileMoneyRail(userId: string): Promise<void> {
    const rail = await this.paymentRoutingService.resolveRailForUser(userId);
    if (rail !== 'mobile_money') {
      throw new BadRequestException(
        'Mobile payment phone verification is not required for your payment region'
      );
    }
  }

  private async resolveHqAccount(currency: string = XAF) {
    const hqUser = await this.hasuraSystemService.getRendasuaHQUser();
    if (!hqUser) throw new BadRequestException('HQ account not configured');
    return this.hasuraSystemService.getAccount(hqUser.id, currency);
  }

  /**
   * Verification charge/refund route from the phone's country, same as payments
   * (getProviderForCountry): CM -> freemopay, TG -> fedapay (XOF) when active,
   * otherwise MyPVit (XAF).
   */
  private async verificationRoute(phoneE164: string): Promise<{
    provider: MobilePaymentIntegrationProvider;
    currency: string;
    iso: string | null;
  }> {
    const iso = parseE164Phone(phoneE164)?.iso ?? null;
    const provider = await this.mobilePaymentsService.getProviderForCountry(iso);
    return { provider, currency: provider === 'fedapay' ? XOF : XAF, iso };
  }

  /**
   * Refund through the rail that took the charge (stored row), so a TG flag flip
   * between charge and refund can't send an XOF FedaPay refund to MyPVit in XAF.
   */
  private async refundRoute(
    phoneE164: string,
    verificationTxId: string
  ): Promise<{ provider: string; currency: string }> {
    const charge =
      await this.mobilePaymentsDatabaseService.getTransactionById(
        verificationTxId
      );
    if (charge?.provider && charge?.currency) {
      return { provider: charge.provider, currency: charge.currency };
    }
    return this.verificationRoute(phoneE164);
  }

  private generateReference(): string {
    const timestamp = Date.now().toString().slice(-8);
    const random = Math.random().toString(36).substr(2, 4);
    return `PHV${timestamp}${random}`;
  }
}

function callbackPath(provider: MobilePaymentIntegrationProvider): string {
  if (provider === 'freemopay' || provider === 'fedapay') return provider;
  return 'mypvit';
}

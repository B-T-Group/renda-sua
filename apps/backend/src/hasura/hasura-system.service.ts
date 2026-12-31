import { normalizeSignupLanguage } from '../auth/signup-language.util';
import type { BusinessMainInterest } from '../businesses/business-focus.util';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GraphQLClient } from 'graphql-request';
import {
  Commission_Payouts_Insert_Input,
  GetPartnersQuery,
  GetRendasuaHQUserQuery,
  InsertCommissionPayoutMutation,
  Partners,
} from '../commissions/generated-types';
import {
  Addresses,
  GetAccountByIdQuery,
  GetUserAgentQuery,
  GetUserBusinessQuery,
  GetUserByIdQuery,
  GetUserClientQuery,
} from '../generated/graphql';
import type { PersonaId } from '../users/persona.types';
import { legacyUserTypeIdForPersonas } from '../users/persona.util';
import { resolveCurrencyFromCountry } from '../country-currency/country-currency.util';
import {
  GET_ACCOUNT_BY_ID,
  GET_USER_ACCOUNT,
  GET_USER_ACCOUNT_BY_LOCATION,
  GET_USER_AGENT,
  GET_USER_BUSINESS,
  GET_AGENT_LOCATION_CONSENT,
  GET_USER_BY_ID,
  GET_USER_BY_ID_WITH_RELATIONS,
  GET_USER_CLIENT,
  UPDATE_AGENT_LOCATION_CONSENT_ANDROID,
  UPDATE_AGENT_LOCATION_CONSENT_IOS,
  UPDATE_AGENT_LOCATION_CONSENT_WEB,
} from './hasura.queries';
import {
  mapExhaustedHasuraQueryError,
  requestHasuraQueryWithInterestOnlyFallback,
} from './hasura-request.util';
import type { LocationConsentPlatform } from '../agents/dto/update-location-tracking-consent.dto';
import { isUuid } from '../common/uuid.util';

/** Row from account lookup queries; used for explicit location vs legacy matching. */
type UserAccountLookupRow = {
  id: string;
  user_id: string;
  currency: string;
  available_balance: number;
  withheld_balance: number;
  business_location_id?: string | null;
  created_at: string;
};

@Injectable()
export class HasuraSystemService {
  private readonly logger = new Logger(HasuraSystemService.name);
  private readonly hasuraUrl: string;
  private readonly adminSecret: string;
  private readonly client: GraphQLClient;

  constructor(private readonly configService: ConfigService) {
    const config = this.configService.get('hasura');

    this.hasuraUrl = config.endpoint || 'http://localhost:8080/v1/graphql';
    this.adminSecret = config.adminSecret || 'myadminsecretkey';

    this.client = new GraphQLClient(this.hasuraUrl, {
      headers: {
        'x-hasura-admin-secret': this.adminSecret,
        'Content-Type': 'application/json',
      },
    });
  }

  /**
   * Creates a GraphQL client with admin secret for system operations
   */
  createClient(): GraphQLClient {
    return new GraphQLClient(this.hasuraUrl, {
      headers: {
        'x-hasura-admin-secret': this.adminSecret,
        'Content-Type': 'application/json',
      },
    });
  }

  /**
   * Execute a GraphQL query with admin privileges
   */
  async executeQuery<T = any>(query: string, variables?: any): Promise<T> {
    try {
      return await requestHasuraQueryWithInterestOnlyFallback(
        (nextQuery) => this.client.request<T>(nextQuery, variables),
        query,
        this.logger
      );
    } catch (error: any) {
      mapExhaustedHasuraQueryError(error);
    }
  }

  /**
   * Execute a GraphQL mutation with admin privileges
   */
  async executeMutation<T = any>(
    mutation: string,
    variables?: any
  ): Promise<T> {
    try {
      return await this.client.request<T>(mutation, variables);
    } catch (error: any) {
      mapExhaustedHasuraQueryError(error);
    }
  }

  /**
   * Create a user account for a given user and currency.
   * When businessLocationId is set, creates a location-scoped account.
   */
  async createUserAccount(
    userId: string,
    currency: string,
    available_balance = 0,
    withheld_balance = 0,
    businessLocationId?: string | null
  ): Promise<any> {
    const mutation = `
      mutation CreateUserAccount($userId: uuid!, $currency: currency_enum!, $available_balance: numeric!, $withheld_balance: numeric!, $businessLocationId: uuid) {
        insert_accounts_one(object: {
          user_id: $userId,
          currency: $currency,
          available_balance: $available_balance,
          withheld_balance: $withheld_balance,
          business_location_id: $businessLocationId
        }) {
          id
          user_id
          currency
          available_balance
          withheld_balance
          business_location_id
        }
      }
    `;
    const result = await this.executeMutation(mutation, {
      userId,
      currency,
      available_balance,
      withheld_balance,
      businessLocationId: businessLocationId ?? null,
    });
    return result.insert_accounts_one;
  }

  /**
   * Get the Hasura endpoint URL
   */
  getHasuraUrl(): string {
    return this.hasuraUrl;
  }

  /**
   * Check if the service is properly configured
   */
  isConfigured(): boolean {
    return !!(this.hasuraUrl && this.adminSecret);
  }

  /**
   * Get the client user using HasuraSystemService (create method if not exists)
   * We'll assume a method getUserById exists or add it to HasuraSystemService if not.
   * Usage:   const clientUser = await this.hasuraSystemService.getUserById(clientUserId);
   * If not present, you should add this to HasuraSystemService:
   */
  async getUserById(userId: string) {
    if (!isUuid(userId)) {
      return null;
    }
    const result = await this.executeQuery<GetUserByIdQuery>(GET_USER_BY_ID, {
      userId,
    });
    return result.users_by_pk;
  }

  /**
   * User row with client, agent, and business relations (admin).
   * Needed for /users/me personas: user-scoped GraphQL can hide relations under RLS.
   */
  async getUserByIdWithRelations(userId: string): Promise<any> {
    if (!isUuid(userId)) {
      return null;
    }
    const result = await this.executeQuery<any>(
      GET_USER_BY_ID_WITH_RELATIONS,
      { userId }
    );
    return result.users_by_pk ?? null;
  }

  /** Counts addresses linked to this user across client, agent, and business personas. */
  async countLinkedAddressesForUser(userId: string): Promise<number> {
    const result = await this.executeQuery<{
      ca: { aggregate: { count: number } | null } | null;
      aa: { aggregate: { count: number } | null } | null;
      ba: { aggregate: { count: number } | null } | null;
    }>(
      `
      query CountUserAddresses($uid: uuid!) {
        ca: client_addresses_aggregate(
          where: {
            client: { user_id: { _eq: $uid } }
            address: { status: { _eq: active } }
          }
        ) {
          aggregate {
            count
          }
        }
        aa: agent_addresses_aggregate(
          where: {
            agent: { user_id: { _eq: $uid } }
            address: { status: { _eq: active } }
          }
        ) {
          aggregate {
            count
          }
        }
        ba: business_addresses_aggregate(
          where: {
            business: { user_id: { _eq: $uid } }
            address: { status: { _eq: active } }
          }
        ) {
          aggregate {
            count
          }
        }
      }
    `,
      { uid: userId }
    );
    const n = (x: { aggregate: { count: number } | null } | null) =>
      x?.aggregate?.count ?? 0;
    return n(result.ca) + n(result.aa) + n(result.ba);
  }

  async setUserTimezone(userId: string, timezone: string): Promise<void> {
    await this.executeMutation(
      `
      mutation SetUserTimezone($id: uuid!, $tz: String!) {
        update_users_by_pk(pk_columns: { id: $id }, _set: { timezone: $tz }) {
          id
        }
      }
    `,
      { id: userId, tz: timezone }
    );
  }

  /**
   * Get client by user ID
   */
  async getClient(id: string): Promise<any> {
    const query = `
      query ($id: uuid!) {
        clients(where: { id: { _eq: $id } }) {
          id
          user_id
        }
      }
    `;
    const result = await this.executeQuery(query, { id });
    return result.clients[0] || null;
  }

  /**
   * Get business by user ID
   */
  async getBusiness(id: string): Promise<any> {
    const query = `
      query ($id: uuid!) {
        businesses(where: { id: { _eq: $id } }) {
          id
          user_id
          name
          is_verified
        }
      }
    `;
    const result = await this.executeQuery(query, { id });
    return result.businesses[0] || null;
  }

  /**
   * Get agent by user ID
   */
  async getAgent(id: string): Promise<any> {
    const query = `
      query ($id: uuid!) {
        agents(where: { id: { _eq: $id } }) {
          id
          user_id
          vehicle_type_id
          is_verified
        }
      }
    `;
    const result = await this.executeQuery(query, { id });
    return result.agents[0] || null;
  }

  /**
   * Prefer one account from a list: location-scoped when businessLocationId is set, else legacy (null location).
   * If multiple rows match (data issue), uses oldest created_at and logs a warning.
   */
  private pickUserAccount(
    accounts: UserAccountLookupRow[] | undefined | null,
    businessLocationId?: string | null
  ): UserAccountLookupRow | null {
    const list = accounts ?? [];
    const useLocation =
      businessLocationId != null && businessLocationId !== '';
    const matches = useLocation
      ? list.filter((a) => a.business_location_id === businessLocationId)
      : list.filter((a) => a.business_location_id == null);
    if (matches.length === 0) return null;
    if (matches.length === 1) return matches[0];
    this.logger.warn(
      `Multiple active accounts match user/currency${useLocation ? ` (location=${businessLocationId})` : ' (legacy, null location)'}; ` +
        `using oldest by created_at (count=${matches.length})`
    );
    return [...matches].sort(
      (a, b) =>
        new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
    )[0];
  }

  /**
   * Get user account by userId and currency.
   * When businessLocationId is provided, returns the account for that location; otherwise the legacy account (business_location_id IS NULL).
   */
  async getAccount(
    userId: string,
    currency: string,
    businessLocationId?: string | null
  ): Promise<any> {
    const hasLocation =
      businessLocationId != null && businessLocationId !== '';
    const result = await this.executeQuery<{ accounts: UserAccountLookupRow[] }>(
      hasLocation ? GET_USER_ACCOUNT_BY_LOCATION : GET_USER_ACCOUNT,
      hasLocation
        ? { userId, currency, businessLocationId }
        : { userId, currency }
    );
    let account = this.pickUserAccount(result.accounts, businessLocationId);
    if (!account) {
      account = await this.createUserAccount(
        userId,
        currency,
        0,
        0,
        hasLocation ? businessLocationId : null
      );
    }
    return account;
  }

  /**
   * Get the primary (or first) business address country for a business.
   * Returns null if the business has no addresses.
   */
  async getBusinessPrimaryAddressCountry(businessId: string): Promise<string | null> {
    const query = `
      query GetBusinessPrimaryAddress($businessId: uuid!) {
        business_addresses(
          where: {
            business_id: { _eq: $businessId }
            address: { status: { _eq: active } }
          }
          limit: 1
        ) {
          address { country }
        }
      }
    `;
    const result = await this.executeQuery<{
      business_addresses: Array<{ address: { country: string } }>;
    }>(query, { businessId });
    const first = result.business_addresses?.[0]?.address?.country;
    return first ?? null;
  }

  /** True if this address is linked to the business via business_addresses. */
  async verifyBusinessAddressOwnership(
    businessId: string,
    addressId: string
  ): Promise<boolean> {
    const query = `
      query VerifyBusinessAddress($businessId: uuid!, $addressId: uuid!) {
        business_addresses(
          where: {
            business_id: { _eq: $businessId }
            address_id: { _eq: $addressId }
            address: { status: { _eq: active } }
          }
          limit: 1
        ) {
          id
        }
      }
    `;
    const result = await this.executeQuery<{
      business_addresses: Array<{ id: string }>;
    }>(query, { businessId, addressId });
    return (result.business_addresses?.length ?? 0) > 0;
  }

  /**
   * Ensure an account exists for a business location (creates if missing).
   * Uses location's address country for currency. Call after inserting a business_location.
   */
  async ensureAccountForBusinessLocation(businessLocationId: string): Promise<any> {
    const query = `
      query GetBusinessLocationForAccount($id: uuid!) {
        business_locations(
          where: { id: { _eq: $id }, address: { status: { _eq: active } } }
          limit: 1
        ) {
          id
          business { user_id }
          address { country }
        }
      }
    `;
    const result = await this.executeQuery<{
      business_locations: Array<{
        id: string;
        business: { user_id: string };
        address: { country: string };
      }>;
    }>(query, { id: businessLocationId });
    const row = result.business_locations?.[0];
    if (!row?.business?.user_id || !row?.address?.country) {
      return null;
    }
    const currency = await this.getCurrencyFromCountry(row.address.country);
    return this.getAccount(row.business.user_id, currency, businessLocationId);
  }

  private async getCurrencyFromCountry(country: string): Promise<string> {
    return resolveCurrencyFromCountry(country, (query, variables) =>
      this.executeQuery(query, variables)
    );
  }

  /**
   * Currency for a business based on its primary address country
   * (e.g. CA → CAD, GA/CM → XAF). Falls back to XAF when unknown.
   */
  async resolveBusinessCurrency(businessId: string): Promise<string> {
    const country = await this.getBusinessPrimaryAddressCountry(businessId);
    if (!country) return 'XAF';
    return this.getCurrencyFromCountry(country);
  }

  /**
   * Get account by ID
   */
  async getAccountById(accountId: string) {
    const result = await this.executeQuery<GetAccountByIdQuery>(
      GET_ACCOUNT_BY_ID,
      {
        accountId,
      }
    );

    return result.accounts_by_pk;
  }

  /**
   * Update user account balances
   */
  async updateUserAccount(
    accountId: string,
    updates: {
      available_balance?: number;
      withheld_balance?: number;
    },
    operation: 'set' | 'inc' = 'set'
  ): Promise<any> {
    const mutation = `
      mutation UpdateUserAccount(
        $accountId: uuid!,
        $availableBalance: numeric,
        $withheldBalance: numeric
      ) {
        update_accounts_by_pk(
          pk_columns: { id: $accountId },
          ${operation === 'inc' ? '_inc' : '_set'}: {
            available_balance: $availableBalance,
            withheld_balance: $withheldBalance
          }
        ) {
          id
          available_balance
          withheld_balance
          total_balance
        }
      }
    `;

    const result = await this.executeMutation(mutation, {
      accountId,
      availableBalance: updates.available_balance,
      withheldBalance: updates.withheld_balance,
    });

    return result.update_accounts_by_pk;
  }


  /**
   * Get user client by user ID
   */
  async getUserClient(userId: string) {
    const clientResult = await this.executeQuery<GetUserClientQuery>(
      GET_USER_CLIENT,
      {
        userId,
      }
    );

    return clientResult.clients[0];
  }

  /**
   * Get user business by user ID
   */
  async getUserBusiness(userId: string) {
    const businessResult = await this.executeQuery<GetUserBusinessQuery>(
      GET_USER_BUSINESS,
      {
        userId,
      }
    );
    return businessResult.businesses[0];
  }

  /**
   * Get user agent by user ID
   */
  async getUserAgent(userId: string) {
    const agentResult = await this.executeQuery<GetUserAgentQuery>(
      GET_USER_AGENT,
      {
        userId,
      }
    );
    return agentResult.agents[0];
  }

  async getAgentLocationConsent(
    agentId: string,
    platform: LocationConsentPlatform
  ): Promise<string | null> {
    const result = await this.executeQuery<{
      agents_by_pk: {
        location_tracking_consent_ios: string;
        location_tracking_consent_android: string;
        location_tracking_consent_web: string;
      } | null;
    }>(GET_AGENT_LOCATION_CONSENT, { id: agentId });
    const row = result.agents_by_pk;
    if (!row) {
      return null;
    }
    if (platform === 'ios') {
      return row.location_tracking_consent_ios;
    }
    if (platform === 'android') {
      return row.location_tracking_consent_android;
    }
    return row.location_tracking_consent_web;
  }

  async updateAgentLocationConsent(
    agentId: string,
    platform: LocationConsentPlatform,
    consent: string
  ): Promise<{
    id: string;
    location_tracking_consent_ios: string;
    location_tracking_consent_android: string;
    location_tracking_consent_web: string;
  } | null> {
    const mutation =
      platform === 'ios'
        ? UPDATE_AGENT_LOCATION_CONSENT_IOS
        : platform === 'android'
          ? UPDATE_AGENT_LOCATION_CONSENT_ANDROID
          : UPDATE_AGENT_LOCATION_CONSENT_WEB;
    const result = await this.executeMutation<{
      update_agents_by_pk: {
        id: string;
        location_tracking_consent_ios: string;
        location_tracking_consent_android: string;
        location_tracking_consent_web: string;
      } | null;
    }>(mutation, { id: agentId, consent });
    return result.update_agents_by_pk;
  }

  /**
   * Save the business focus and mark it confirmed: any explicit pick answers
   * "What does your business do?" so the app stops asking.
   */
  async getBusinessTaxProfile(
    businessId: string
  ): Promise<{ is_tax_exempt: boolean; gst_number: string | null; qst_number: string | null } | null> {
    const query = 'query BusinessTaxProfile($id: uuid!) { businesses_by_pk(id: $id) { is_tax_exempt gst_number qst_number } }';
    const result = await this.executeQuery<{
      businesses_by_pk: { is_tax_exempt: boolean; gst_number: string | null; qst_number: string | null } | null;
    }>(query, { id: businessId });
    return result.businesses_by_pk;
  }

  async updateBusinessTaxProfile(
    businessId: string,
    patch: { is_tax_exempt?: boolean; gst_number?: string | null; qst_number?: string | null }
  ): Promise<{ is_tax_exempt: boolean; gst_number: string | null; qst_number: string | null } | null> {
    const mutation = 'mutation UpdateBusinessTaxProfile($id: uuid!, $set: businesses_set_input!) { update_businesses_by_pk(pk_columns: { id: $id }, _set: $set) { is_tax_exempt gst_number qst_number } }';
    const result = await this.executeMutation<{
      update_businesses_by_pk: { is_tax_exempt: boolean; gst_number: string | null; qst_number: string | null } | null;
    }>(mutation, { id: businessId, set: patch });
    return result.update_businesses_by_pk;
  }

  async updateBusinessName(
    businessId: string,
    name: string
  ): Promise<{ id: string; name: string } | null> {
    const mutation = `
      mutation UpdateBusinessName($id: uuid!, $name: String!) {
        update_businesses_by_pk(
          pk_columns: { id: $id }
          _set: { name: $name }
        ) {
          id
          name
        }
      }
    `;
    const result = await this.executeMutation<{
      update_businesses_by_pk: { id: string; name: string } | null;
    }>(mutation, { id: businessId, name });
    return result.update_businesses_by_pk;
  }

  async updateBusinessMainInterest(
    businessId: string,
    mainInterest: BusinessMainInterest
  ): Promise<{
    id: string;
    main_interest: BusinessMainInterest;
    main_interest_confirmed_at: string | null;
  } | null> {
    const mutation = `
      mutation UpdateBusinessMainInterest($id: uuid!, $set: businesses_set_input!) {
        update_businesses_by_pk(pk_columns: { id: $id }, _set: $set) {
          id
          main_interest
          main_interest_confirmed_at
        }
      }
    `;
    const set = {
      main_interest: mainInterest,
      main_interest_confirmed_at: new Date().toISOString(),
    };
    const result = await this.executeMutation<{
      update_businesses_by_pk: {
        id: string;
        main_interest: BusinessMainInterest;
        main_interest_confirmed_at: string | null;
      } | null;
    }>(mutation, { id: businessId, set });
    return result.update_businesses_by_pk;
  }

  async updateAgentFocus(
    agentId: string,
    focus: string,
    goOffline?: boolean
  ): Promise<{
    id: string;
    focus: string;
    is_available: boolean;
    focus_confirmed_at: string | null;
  } | null> {
    const mutation = `
      mutation UpdateAgentFocus($id: uuid!, $set: agents_set_input!) {
        update_agents_by_pk(pk_columns: { id: $id }, _set: $set) {
          id
          focus
          is_available
          focus_confirmed_at
        }
      }
    `;
    // Any explicit pick counts as answering "How do you want to earn?".
    const confirmed = { focus, focus_confirmed_at: new Date().toISOString() };
    const set = goOffline ? { ...confirmed, is_available: false } : confirmed;
    const result = await this.executeMutation<{
      update_agents_by_pk: {
        id: string;
        focus: string;
        is_available: boolean;
        focus_confirmed_at: string | null;
      } | null;
    }>(mutation, { id: agentId, set });
    return result.update_agents_by_pk;
  }

  async updateAgentAvailability(
    agentId: string,
    available: boolean
  ): Promise<{ id: string; is_available: boolean } | null> {
    const mutation = `
      mutation UpdateAgentAvailability($id: uuid!, $available: Boolean!) {
        update_agents_by_pk(
          pk_columns: { id: $id }
          _set: { is_available: $available }
        ) {
          id
          is_available
        }
      }
    `;
    const result = await this.executeMutation<{
      update_agents_by_pk: { id: string; is_available: boolean } | null;
    }>(mutation, { id: agentId, available });
    return result.update_agents_by_pk;
  }

  async countAgentActiveOrders(agentId: string): Promise<number> {
    const query = `
      query GetAgentActiveOrderCount($agentId: uuid!) {
        orders_aggregate(
          where: {
            assigned_agent_id: { _eq: $agentId }
            current_status: { _in: ["assigned_to_agent", "picked_up", "in_transit", "out_for_delivery"] }
          }
        ) {
          aggregate {
            count
          }
        }
      }
    `;
    const result = await this.executeQuery<{
      orders_aggregate: { aggregate: { count: number } | null } | null;
    }>(query, { agentId });
    return result.orders_aggregate?.aggregate?.count ?? 0;
  }

  /**
   * Get all user addresses by user ID and user type
   */
  async getAllUserAddresses(
    userId: string,
    userType: string
  ): Promise<(Addresses & { formatted_address: string })[]> {
    let query: string;

    switch (userType) {
      case 'client':
        query = `
          query GetAllClientAddresses($userId: uuid!) {
            client_addresses(where: {client: {user_id: {_eq: $userId}}, address: {status: {_eq: active}}}) {
              address {
                id
                address_line_1
                address_line_2
                city
                state
                postal_code
                country
                is_primary
                address_type
                status
                latitude
                longitude
                created_at
                updated_at
              }
            }
          }
        `;
        break;
      case 'agent':
        query = `
          query GetAllAgentAddresses($userId: uuid!) {
            agent_addresses(where: {agent: {user_id: {_eq: $userId}}, address: {status: {_eq: active}}}) {
              address {
                id
                address_line_1
                address_line_2
                city
                state
                postal_code
                country
                is_primary
                address_type
                status
                latitude
                longitude
                created_at
                updated_at
              }
            }
          }
        `;
        break;
      case 'business':
        query = `
          query GetAllBusinessAddresses($userId: uuid!) {
            business_addresses(where: {business: {user_id: {_eq: $userId}}, address: {status: {_eq: active}}}) {
              address {
                id
                address_line_1
                address_line_2
                city
                state
                postal_code
                country
                is_primary
                address_type
                status
                latitude
                longitude
                created_at
                updated_at
              }
            }
          }
        `;
        break;
      default:
        throw new Error('Invalid user type');
    }

    const addressResult = await this.executeQuery(query, {
      userId,
    });

    const addresses =
      addressResult.client_addresses ||
      addressResult.agent_addresses ||
      addressResult.business_addresses;

    return (
      addresses
        ?.map((item: any) => {
          const address = item.address;
          if (!address) return null;

          // Create formatted address by combining address fields
          const addressParts = [
            address.address_line_1,
            address.address_line_2,
            address.city,
            address.state,
            address.postal_code,
            address.country,
          ].filter((part) => part && part.trim() !== '');

          return {
            ...address,
            formatted_address: addressParts.join(', '),
          };
        })
        .filter(Boolean) || []
    );
  }

  /**
   * Get active partners
   */
  async getPartners(): Promise<Partners[]> {
    const query = `
      query GetActivePartners {
        partners(where: { is_active: { _eq: true } }) {
          id
          user_id
          company_name
          base_delivery_fee_commission
          per_km_delivery_fee_commission
          item_commission
          is_active
          created_at
          updated_at
        }
      }
    `;

    const response = await this.executeQuery<GetPartnersQuery>(query);
    return response.partners || [];
  }

  /**
   * Get RendaSua HQ user
   */
  async getRendasuaHQUser(): Promise<
    GetRendasuaHQUserQuery['users'][0] | null
  > {
    const query = `
      query GetRendasuaHQUser {
        users(where: { email: { _eq: "hq@rendasua.com" } }) {
          id
          user_type_id
          first_name
          last_name
          email
          phone_number
        }
      }
    `;

    const response = await this.executeQuery<GetRendasuaHQUserQuery>(query);
    return response.users?.[0] || null;
  }

  /**
   * Insert commission payout audit record
   */
  async insertCommissionPayout(payout: {
    orderId: string;
    recipientUserId: string;
    recipientType: string;
    commissionType: string;
    amount: number;
    currency: string;
    commissionPercentage?: number;
    accountTransactionId: string;
  }): Promise<InsertCommissionPayoutMutation['insert_commission_payouts_one']> {
    const mutation = `
      mutation InsertCommissionPayout($payout: commission_payouts_insert_input!) {
        insert_commission_payouts_one(object: $payout) {
          id
        }
      }
    `;

    const variables = {
      payout: {
        order_id: payout.orderId,
        recipient_user_id: payout.recipientUserId,
        recipient_type: payout.recipientType,
        commission_type: payout.commissionType,
        amount: payout.amount,
        currency: payout.currency,
        commission_percentage: payout.commissionPercentage,
        account_transaction_id: payout.accountTransactionId,
      } as Commission_Payouts_Insert_Input,
    };

    const response = await this.executeMutation<InsertCommissionPayoutMutation>(
      mutation,
      variables
    );
    return response.insert_commission_payouts_one;
  }

  /**
   * Create a new user record
   */
  async createUser(userData: {
    email: string;
    first_name: string;
    last_name: string;
    phone_number?: string;
    user_type_id: string;
  }): Promise<any> {
    const mutation = `
      mutation CreateUser(
        $email: String!, 
        $first_name: String!, 
        $last_name: String!, 
        $phone_number: String,
        $user_type_id: user_types_enum!
      ) {
        insert_users_one(object: {
          email: $email,
          first_name: $first_name,
          last_name: $last_name,
          phone_number: $phone_number,
          user_type_id: $user_type_id
        }) {
          id
          email
          first_name
          last_name
          phone_number
          phone_number_verified
          email_verified
          user_type_id
          created_at
          updated_at
        }
      }
    `;

    const result = await this.executeMutation(mutation, {
      email: userData.email,
      first_name: userData.first_name,
      last_name: userData.last_name,
      phone_number: userData.phone_number,
      user_type_id: userData.user_type_id,
    });

    return result.insert_users_one;
  }

  /**
   * Single insert with nested client and/or agent and/or business (signup / complete profile).
   */
  async insertUserWithPersonas(params: {
    preferred_language?: string;
    email?: string | null;
    first_name: string;
    last_name: string;
    phone_number?: string | null;
    email_verified?: boolean;
    personas: PersonaId[];
    vehicle_type_id?: string;
    agent_focus?: 'delivery' | 'commercial' | 'both';
    business_name?: string;
    main_interest?: 'sell_items' | 'rent_items' | 'both';
    /** True when the caller sent main_interest explicitly (stamps main_interest_confirmed_at). */
    main_interest_confirmed?: boolean;
    business_referral_agent_id?: string;
    business_referral_business_id?: string;
    business_referral_code_used?: string;
    agent_referral_agent_id?: string;
    agent_referral_business_id?: string;
    agent_referral_code_used?: string;
  }): Promise<{
    user: any;
    client?: any;
    agent?: any;
    business?: any;
  }> {
    const { mutation, variables } = this.buildMultiPersonaUserInsert(params);
    const result = await this.executeMutation(mutation, variables);
    const u = result.insert_users_one;
    return {
      user: {
        id: u.id,
        email: u.email,
        first_name: u.first_name,
        last_name: u.last_name,
        phone_number: u.phone_number,
        phone_number_verified: u.phone_number_verified,
        email_verified: u.email_verified,
        user_type_id: u.user_type_id,
        created_at: u.created_at,
        updated_at: u.updated_at,
      },
      client: u.client ?? undefined,
      agent: u.agent ?? undefined,
      business: u.business ?? undefined,
    };
  }

  private buildMultiPersonaUserInsert(params: {
    preferred_language?: string;
    email?: string | null;
    first_name: string;
    last_name: string;
    phone_number?: string | null;
    email_verified?: boolean;
    personas: PersonaId[];
    vehicle_type_id?: string;
    agent_focus?: 'delivery' | 'commercial' | 'both';
    business_name?: string;
    main_interest?: 'sell_items' | 'rent_items' | 'both';
    /** True when the caller sent main_interest explicitly (stamps main_interest_confirmed_at). */
    main_interest_confirmed?: boolean;
    business_referral_agent_id?: string;
    business_referral_business_id?: string;
    business_referral_code_used?: string;
    agent_referral_agent_id?: string;
    agent_referral_business_id?: string;
    agent_referral_code_used?: string;
  }): { mutation: string; variables: Record<string, unknown> } {
    const { personas } = params;
    const varDecls: string[] = [
      '$email: String',
      '$first_name: String!',
      '$last_name: String!',
      '$phone_number: String',
      '$email_verified: Boolean!',
      '$user_type_id: user_types_enum!',
    ];
    const vars: Record<string, unknown> = {
      email: params.email,
      first_name: params.first_name,
      last_name: params.last_name,
      phone_number: params.phone_number ?? null,
      email_verified: params.email_verified ?? false,
      user_type_id: legacyUserTypeIdForPersonas(personas),
    };
    const objectFields = [
      'email: $email',
      'first_name: $first_name',
      'last_name: $last_name',
      'phone_number: $phone_number',
      'email_verified: $email_verified',
      'user_type_id: $user_type_id',
    ];
    const returnSel = [
      'id',
      'email',
      'first_name',
      'last_name',
      'phone_number',
      'phone_number_verified',
      'email_verified',
      'user_type_id',
      'created_at',
      'updated_at',
    ];
    const preferredLanguage = normalizeSignupLanguage(params.preferred_language);
    if (preferredLanguage) {
      varDecls.push('$preferred_language: String!');
      vars.preferred_language = preferredLanguage;
      objectFields.push('preferred_language: $preferred_language');
    }
    if (personas.includes('client')) {
      objectFields.push('client: { data: {} }');
      returnSel.push('client { id user_id created_at updated_at }');
    }
    if (personas.includes('agent')) {
      varDecls.push('$vehicle_type_id: vehicle_types_enum!');
      varDecls.push('$agent_focus: agent_focus_enum!');
      vars.vehicle_type_id = params.vehicle_type_id || 'other';
      vars.agent_focus = params.agent_focus ?? 'both';
      const agentDataFields = [
        'vehicle_type_id: $vehicle_type_id',
        'focus: $agent_focus',
      ];
      if (params.agent_focus) {
        // The signup form asked; don't ask again on first Home.
        varDecls.push('$agent_focus_confirmed_at: timestamptz!');
        vars.agent_focus_confirmed_at = new Date().toISOString();
        agentDataFields.push('focus_confirmed_at: $agent_focus_confirmed_at');
      }
      if (params.agent_referral_agent_id && params.agent_referral_code_used) {
        varDecls.push('$agent_referred_by_agent_id: uuid!');
        varDecls.push('$agent_referral_code_used: String!');
        vars.agent_referred_by_agent_id = params.agent_referral_agent_id;
        vars.agent_referral_code_used = params.agent_referral_code_used;
        agentDataFields.push(
          'referred_by_agent_id: $agent_referred_by_agent_id'
        );
        agentDataFields.push('referral_code_used: $agent_referral_code_used');
      } else if (
        params.agent_referral_business_id &&
        params.agent_referral_code_used
      ) {
        varDecls.push('$agent_referred_by_business_id: uuid!');
        varDecls.push('$agent_referral_code_used: String!');
        vars.agent_referred_by_business_id = params.agent_referral_business_id;
        vars.agent_referral_code_used = params.agent_referral_code_used;
        agentDataFields.push(
          'referred_by_business_id: $agent_referred_by_business_id'
        );
        agentDataFields.push('referral_code_used: $agent_referral_code_used');
      }
      objectFields.push(`agent: { data: { ${agentDataFields.join(', ')} } }`);
      returnSel.push(
        'agent { id user_id vehicle_type_id focus focus_confirmed_at is_verified created_at updated_at }'
      );
    }
    if (personas.includes('business')) {
      varDecls.push('$business_name: String!');
      varDecls.push('$main_interest: business_main_interest_enum!');
      varDecls.push('$ai_tokens: Int!');
      varDecls.push('$ai_tokens_nongiftable: Int!');
      vars.business_name = params.business_name ?? '';
      vars.main_interest = params.main_interest ?? 'sell_items';
      vars.ai_tokens = 20;
      vars.ai_tokens_nongiftable = 20;
      const businessDataFields = [
        'name: $business_name',
        'main_interest: $main_interest',
        'ai_tokens: $ai_tokens',
        'ai_tokens_nongiftable: $ai_tokens_nongiftable',
      ];
      if (params.main_interest_confirmed) {
        // The caller asked; don't ask again on first Home.
        varDecls.push('$main_interest_confirmed_at: timestamptz!');
        vars.main_interest_confirmed_at = new Date().toISOString();
        businessDataFields.push(
          'main_interest_confirmed_at: $main_interest_confirmed_at'
        );
      }
      if (params.business_referral_agent_id && params.business_referral_code_used) {
        varDecls.push('$referred_by_agent_id: uuid!');
        varDecls.push('$referral_code_used: String!');
        varDecls.push('$referral_applied_at: timestamptz!');
        vars.referred_by_agent_id = params.business_referral_agent_id;
        vars.referral_code_used = params.business_referral_code_used;
        vars.referral_applied_at = new Date().toISOString();
        businessDataFields.push('referred_by_agent_id: $referred_by_agent_id');
        businessDataFields.push('referral_code_used: $referral_code_used');
        businessDataFields.push('referral_applied_at: $referral_applied_at');
      } else if (
        params.business_referral_business_id &&
        params.business_referral_code_used
      ) {
        varDecls.push('$referred_by_business_id: uuid!');
        varDecls.push('$referral_code_used: String!');
        varDecls.push('$referral_applied_at: timestamptz!');
        vars.referred_by_business_id = params.business_referral_business_id;
        vars.referral_code_used = params.business_referral_code_used;
        vars.referral_applied_at = new Date().toISOString();
        businessDataFields.push(
          'referred_by_business_id: $referred_by_business_id'
        );
        businessDataFields.push('referral_code_used: $referral_code_used');
        businessDataFields.push('referral_applied_at: $referral_applied_at');
      }
      objectFields.push(
        `business: { data: { ${businessDataFields.join(', ')} } }`
      );
      returnSel.push(
        'business { id user_id name main_interest main_interest_confirmed_at is_verified ai_tokens created_at updated_at }'
      );
    }
    const mutation = `
      mutation InsertUserMulti(${varDecls.join(', ')}) {
        insert_users_one(object: {
          ${objectFields.join('\n          ')}
        }) {
          ${returnSel.join('\n          ')}
        }
      }
    `;
    return { mutation, variables: vars };
  }

  /**
   * Create a new user with client record using nested query
   */
  async createUserWithClient(userData: {
    email: string;
    first_name: string;
    last_name: string;
    phone_number?: string;
    user_type_id: string;
  }): Promise<{ user: any; client: any }> {
    const mutation = `
      mutation CreateUserWithClient(
        $email: String!, 
        $first_name: String!, 
        $last_name: String!, 
        $phone_number: String,
        $user_type_id: user_types_enum!
      ) {
        insert_users_one(object: {
          email: $email,
          first_name: $first_name,
          last_name: $last_name,
          phone_number: $phone_number,
          user_type_id: $user_type_id,
          client: {
            data: {}
          }
        }) {
          id
          email
          first_name
          last_name
          phone_number
          phone_number_verified
          email_verified
          user_type_id
          created_at
          updated_at
          client {
            id
            user_id
            created_at
            updated_at
          }
        }
      }
    `;

    const result = await this.executeMutation(mutation, {
      email: userData.email,
      first_name: userData.first_name,
      last_name: userData.last_name,
      phone_number: userData.phone_number,
      user_type_id: userData.user_type_id,
    });

    const user = result.insert_users_one;
    const client = user.client;

    return {
      user: {
        id: user.id,
        email: user.email,
        first_name: user.first_name,
        last_name: user.last_name,
        phone_number: user.phone_number,
        phone_number_verified: user.phone_number_verified,
        email_verified: user.email_verified,
        user_type_id: user.user_type_id,
        created_at: user.created_at,
        updated_at: user.updated_at,
      },
      client: {
        id: client.id,
        user_id: client.user_id,
        created_at: client.created_at,
        updated_at: client.updated_at,
      },
    };
  }

  /**
   * Create a new user with agent record using nested query
   */
  async createUserWithAgent(
    userData: {
      email: string;
      first_name: string;
      last_name: string;
      phone_number?: string;
      user_type_id: string;
    },
    agentData: { vehicle_type_id: string }
  ): Promise<{ user: any; agent: any }> {
    const mutation = `
      mutation CreateUserWithAgent(
        $email: String!, 
        $first_name: String!, 
        $last_name: String!, 
        $phone_number: String,
        $user_type_id: user_types_enum!,
        $vehicle_type_id: vehicle_types_enum!
      ) {
        insert_users_one(object: {
          email: $email,
          first_name: $first_name,
          last_name: $last_name,
          phone_number: $phone_number,
          user_type_id: $user_type_id,
          agent: {
            data: {
              vehicle_type_id: $vehicle_type_id
            }
          }
        }) {
          id
          email
          first_name
          last_name
          phone_number
          phone_number_verified
          email_verified
          user_type_id
          created_at
          updated_at
          agent {
            id
            user_id
            vehicle_type_id
            is_verified
            created_at
            updated_at
          }
        }
      }
    `;

    const result = await this.executeMutation(mutation, {
      email: userData.email,
      first_name: userData.first_name,
      last_name: userData.last_name,
      phone_number: userData.phone_number,
      user_type_id: userData.user_type_id,
      vehicle_type_id: agentData.vehicle_type_id,
    });

    const user = result.insert_users_one;
    const agent = user.agent;

    return {
      user: {
        id: user.id,
        email: user.email,
        first_name: user.first_name,
        last_name: user.last_name,
        phone_number: user.phone_number,
        phone_number_verified: user.phone_number_verified,
        email_verified: user.email_verified,
        user_type_id: user.user_type_id,
        created_at: user.created_at,
        updated_at: user.updated_at,
      },
      agent: {
        id: agent.id,
        user_id: agent.user_id,
        vehicle_type_id: agent.vehicle_type_id,
        is_verified: agent.is_verified,
        created_at: agent.created_at,
        updated_at: agent.updated_at,
      },
    };
  }

  /**
   * Create a new user with business record using nested query
   */
  async createUserWithBusiness(
    userData: {
      email: string;
      first_name: string;
      last_name: string;
      phone_number?: string;
      user_type_id: string;
    },
    businessData: {
      name: string;
      main_interest?: 'sell_items' | 'rent_items' | 'both';
      /** True when the caller sent main_interest explicitly. */
      main_interest_confirmed?: boolean;
    }
  ): Promise<{ user: any; business: any }> {
    const mutation = `
      mutation CreateUserWithBusiness(
        $email: String!, 
        $first_name: String!, 
        $last_name: String!, 
        $phone_number: String,
        $user_type_id: user_types_enum!,
        $business_name: String!,
        $main_interest: business_main_interest_enum!
        $main_interest_confirmed_at: timestamptz
      ) {
        insert_users_one(object: {
          email: $email,
          first_name: $first_name,
          last_name: $last_name,
          phone_number: $phone_number,
          user_type_id: $user_type_id,
          business: {
            data: {
              name: $business_name
              main_interest: $main_interest
              main_interest_confirmed_at: $main_interest_confirmed_at
            }
          }
        }) {
          id
          email
          first_name
          last_name
          phone_number
          phone_number_verified
          email_verified
          user_type_id
          created_at
          updated_at
          business {
            id
            user_id
            name
            main_interest
            main_interest_confirmed_at
            is_verified
            created_at
            updated_at
          }
        }
      }
    `;

    const result = await this.executeMutation(mutation, {
      email: userData.email,
      first_name: userData.first_name,
      last_name: userData.last_name,
      phone_number: userData.phone_number,
      user_type_id: userData.user_type_id,
      business_name: businessData.name,
      main_interest: businessData.main_interest ?? 'sell_items',
      main_interest_confirmed_at: businessData.main_interest_confirmed
        ? new Date().toISOString()
        : null,
    });

    const user = result.insert_users_one;
    const business = user.business;

    return {
      user: {
        id: user.id,
        email: user.email,
        first_name: user.first_name,
        last_name: user.last_name,
        phone_number: user.phone_number,
        phone_number_verified: user.phone_number_verified,
        email_verified: user.email_verified,
        user_type_id: user.user_type_id,
        created_at: user.created_at,
        updated_at: user.updated_at,
      },
      business: {
        id: business.id,
        user_id: business.user_id,
        name: business.name,
        main_interest: business.main_interest,
        is_verified: business.is_verified,
        created_at: business.created_at,
        updated_at: business.updated_at,
      },
    };
  }
}

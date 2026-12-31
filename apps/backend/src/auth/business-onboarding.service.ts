import {
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  Optional,
} from '@nestjs/common';
import { CatalogCacheService } from '../catalog-cache/catalog-cache.service';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import type { PersonaId } from '../users/persona.types';
import { Auth0Service } from './auth0.service';
import {
  hasDualLocationActivities,
  mainInterestFromActivities,
  normalizeBusinessActivities,
  resolveActivityLocationSpecs,
  saveBusinessSignupActivities,
  type BusinessActivity,
} from './business-activities.util';
import type {
  SaveBusinessOnboardingActivitiesDto,
  SaveBusinessOnboardingAddressDto,
  SaveBusinessOnboardingNameDto,
} from './dto/business-onboarding.dto';
import { BusinessProvisioningService } from './provisioning/business-provisioning.service';
import { ReferralProvisioningService } from './provisioning/referral-provisioning.service';

export type BusinessOnboardingStep = 'activities' | 'name' | 'address' | 'done';

export interface OnboardingLocationSummary {
  id: string;
  name: string;
  isRestaurant: boolean;
  isPrimary: boolean;
  storeSetupCompleted: boolean;
  hoursConfirmed: boolean;
  commissionPricingMode: string;
  address: {
    id: string;
    street: string;
    city: string;
    region: string;
    postalCode: string;
    country: string;
    latitude: number | null;
    longitude: number | null;
  } | null;
}

export interface BusinessOnboardingStatus {
  hasBusiness: boolean;
  businessId: string | null;
  businessName: string;
  activities: BusinessActivity[];
  hasDualLocations: boolean;
  country: string | null;
  hasLocations: boolean;
  locations: OnboardingLocationSummary[];
  nextStep: BusinessOnboardingStep;
  onboardingRequired: boolean;
}

interface UserBusinessRow {
  id: string;
  country: string | null;
  phone_number: string | null;
  client?: { id: string } | null;
  agent?: { id: string } | null;
  business?: {
    id: string;
    name: string;
    signup_activities?: string[] | null;
    main_interest?: string | null;
    main_interest_confirmed_at?: string | null;
    lifecycle_status?: string | null;
    business_locations: Array<{
      id: string;
      name: string;
      address_id: string;
      is_restaurant: boolean;
      is_primary: boolean;
      store_setup_completed: boolean;
      hours_confirmed: boolean;
      commission_pricing_mode: string;
      address?: {
        id: string;
        address_line_1: string;
        city: string;
        state: string;
        postal_code: string;
        country: string;
        latitude: number | null;
        longitude: number | null;
      } | null;
    }>;
  } | null;
}

@Injectable()
export class BusinessOnboardingService {
  private readonly logger = new Logger(BusinessOnboardingService.name);

  constructor(
    private readonly hasura: HasuraSystemService,
    private readonly auth0: Auth0Service,
    private readonly businessProvisioning: BusinessProvisioningService,
    private readonly referralProvisioning: ReferralProvisioningService,
    @Optional() private readonly catalogCache?: CatalogCacheService
  ) {}

  private async loadUserBusiness(userId: string): Promise<UserBusinessRow | null> {
    const res = await this.hasura.executeQuery<{
      users_by_pk: UserBusinessRow | null;
    }>(
      `query LoadBusinessOnboardingUser($id: uuid!) {
        users_by_pk(id: $id) {
          id
          country
          phone_number
          client { id }
          agent { id }
          business {
            id
            name
            signup_activities
            main_interest
            main_interest_confirmed_at
            lifecycle_status
            business_locations(
              where: { is_active: { _eq: true } }
              order_by: [{ is_primary: desc }, { created_at: asc }]
            ) {
              id
              name
              address_id
              is_restaurant
              is_primary
              store_setup_completed
              hours_confirmed
              commission_pricing_mode
              address {
                id
                address_line_1
                city
                state
                postal_code
                country
                latitude
                longitude
              }
            }
          }
        }
      }`,
      { id: userId }
    );
    return res?.users_by_pk ?? null;
  }

  private mapLocations(
    rows: NonNullable<UserBusinessRow['business']>['business_locations']
  ): OnboardingLocationSummary[] {
    return (rows ?? []).map((loc) => ({
      id: loc.id,
      name: loc.name,
      isRestaurant: loc.is_restaurant === true,
      isPrimary: loc.is_primary === true,
      storeSetupCompleted: loc.store_setup_completed !== false,
      hoursConfirmed: loc.hours_confirmed === true,
      commissionPricingMode: loc.commission_pricing_mode || 'included_in_price',
      address: loc.address
        ? {
            id: loc.address.id,
            street: loc.address.address_line_1 || '',
            city: loc.address.city || '',
            region: loc.address.state || '',
            postalCode: loc.address.postal_code || '',
            country: loc.address.country || '',
            latitude: loc.address.latitude ?? null,
            longitude: loc.address.longitude ?? null,
          }
        : null,
    }));
  }

  async getStatus(userId: string): Promise<BusinessOnboardingStatus> {
    const user = await this.loadUserBusiness(userId);
    const biz = user?.business ?? null;
    if (!biz) {
      return {
        hasBusiness: false,
        businessId: null,
        businessName: '',
        activities: [],
        hasDualLocations: false,
        country: user?.country ?? null,
        hasLocations: false,
        locations: [],
        nextStep: 'activities',
        onboardingRequired: false,
      };
    }

    const activities = normalizeBusinessActivities(biz.signup_activities) ?? [];
    const dual = hasDualLocationActivities(activities);
    const locations = this.mapLocations(biz.business_locations);
    const hasLocations = locations.length > 0;
    const trimmedBizName = (biz.name || '').trim();

    let nextStep: BusinessOnboardingStep = 'done';
    if (!hasLocations) {
      if (activities.length === 0 && !trimmedBizName) {
        nextStep = 'activities';
      } else if (!trimmedBizName) {
        nextStep = 'name';
      } else {
        nextStep = 'address';
      }
    }

    // Legacy named businesses with no signup_activities and no locations are
    // handled by the dashboard "Add your store address" recovery card rather
    // than blocking the user with the full-screen signup onboarding flow.
    const isLegacyNamedWithoutLocation =
      !hasLocations &&
      Boolean(trimmedBizName) &&
      activities.length === 0 &&
      biz.lifecycle_status === 'active';

    const onboardingRequired = !hasLocations && !isLegacyNamedWithoutLocation;

    return {
      hasBusiness: true,
      businessId: biz.id,
      businessName: trimmedBizName,
      activities,
      hasDualLocations: dual,
      country: user?.country ?? null,
      hasLocations,
      locations,
      nextStep,
      onboardingRequired,
    };
  }

  async saveActivities(
    userId: string,
    dto: SaveBusinessOnboardingActivitiesDto,
    auth0Sub?: string
  ): Promise<{
    success: true;
    businessId: string;
    activities: BusinessActivity[];
    hasDualLocations: boolean;
  }> {
    const activities = normalizeBusinessActivities(dto.activities);
    if (!activities || activities.length === 0) {
      throw new HttpException(
        {
          success: false,
          code: 'ACTIVITIES_REQUIRED',
          error: 'Please select at least one business activity.',
        },
        HttpStatus.BAD_REQUEST
      );
    }

    const user = await this.loadUserBusiness(userId);
    if (!user) {
      throw new HttpException(
        { success: false, error: 'User not found' },
        HttpStatus.NOT_FOUND
      );
    }

    const mainInterest = mainInterestFromActivities(activities);
    const nowIso = new Date().toISOString();
    let businessId = user.business?.id;

    if (!businessId) {
      const referral = await this.referralProvisioning.resolveSignupReferral(
        ['business'],
        dto.referralCode
      );
      const refFields =
        this.referralProvisioning.getBusinessInsertReferralFields(referral);
      const created = await this.hasura.executeMutation<{
        insert_businesses_one: { id: string };
      }>(
        `mutation CreateOnboardingBusiness(
          $userId: uuid!
          $mainInterest: business_main_interest_enum!
          $confirmedAt: timestamptz!
          $refAgentId: uuid
          $refBusinessId: uuid
          $refCode: String
          $refAt: timestamptz
        ) {
          insert_businesses_one(object: {
            user_id: $userId
            name: ""
            main_interest: $mainInterest
            main_interest_confirmed_at: $confirmedAt
            ai_tokens: 20
            ai_tokens_nongiftable: 20
            ai_reel_tokens: 1
            referred_by_agent_id: $refAgentId
            referred_by_business_id: $refBusinessId
            referral_code_used: $refCode
            referral_applied_at: $refAt
          }) {
            id
          }
        }`,
        {
          userId,
          mainInterest,
          confirmedAt: nowIso,
          refAgentId: refFields.business_referral_agent_id ?? null,
          refBusinessId: refFields.business_referral_business_id ?? null,
          refCode: refFields.business_referral_code_used ?? null,
          refAt: refFields.business_referral_code_used ? nowIso : null,
        }
      );
      businessId = created.insert_businesses_one.id;

      if (auth0Sub) {
        const personas: PersonaId[] = ['business'];
        if (user.client?.id) personas.push('client');
        if (user.agent?.id) personas.push('agent');
        await this.auth0
          .setRendasuaUserMetadata({
            auth0Sub,
            userId,
            defaultRole: 'business',
            allowedRoles: [...new Set(['user', ...personas])],
          })
          .catch((err: unknown) => {
            const msg = err instanceof Error ? err.message : String(err);
            this.logger.warn(`onboarding Auth0 metadata sync failed: ${msg}`);
          });
      }
    } else {
      await this.hasura.executeMutation(
        `mutation UpdateOnboardingBusinessInterest(
          $id: uuid!
          $mainInterest: business_main_interest_enum!
          $confirmedAt: timestamptz!
        ) {
          update_businesses_by_pk(
            pk_columns: { id: $id }
            _set: {
              main_interest: $mainInterest
              main_interest_confirmed_at: $confirmedAt
            }
          ) { id }
        }`,
        { id: businessId, mainInterest, confirmedAt: nowIso }
      );
    }

    await saveBusinessSignupActivities(
      this.hasura,
      businessId,
      activities,
      (msg) => this.logger.warn('onboarding signup_activities save failed: ' + msg)
    );

    return {
      success: true,
      businessId,
      activities,
      hasDualLocations: hasDualLocationActivities(activities),
    };
  }


  async saveName(
    userId: string,
    dto: SaveBusinessOnboardingNameDto
  ): Promise<{
    success: true;
    businessId: string;
    businessName: string;
    hasDualLocations: boolean;
  }> {
    const user = await this.loadUserBusiness(userId);
    const biz = user?.business;
    if (!biz) {
      throw new HttpException(
        {
          success: false,
          code: 'BUSINESS_NOT_STARTED',
          error: 'Please select your business activities first.',
        },
        HttpStatus.BAD_REQUEST
      );
    }

    const name = (dto.name || '').trim();
    if (name.length < 2) {
      throw new HttpException(
        {
          success: false,
          code: 'BUSINESS_NAME_REQUIRED',
          error: 'Please enter your business name (at least 2 characters).',
        },
        HttpStatus.BAD_REQUEST
      );
    }

    const activities = normalizeBusinessActivities(biz.signup_activities) ?? [
      'store',
    ];

    await this.hasura.executeMutation(
      `mutation UpdateOnboardingBusinessName($id: uuid!, $name: String!) {
        update_businesses_by_pk(pk_columns: { id: $id }, _set: { name: $name }) {
          id
          name
        }
      }`,
      { id: biz.id, name }
    );

    return {
      success: true,
      businessId: biz.id,
      businessName: name,
      hasDualLocations: hasDualLocationActivities(activities),
    };
  }

  async saveAddress(
    userId: string,
    dto: SaveBusinessOnboardingAddressDto
  ): Promise<{
    success: true;
    alreadyCreated: boolean;
    businessId: string;
    locations: OnboardingLocationSummary[];
  }> {
    const user = await this.loadUserBusiness(userId);
    const biz = user?.business;
    if (!biz) {
      throw new HttpException(
        {
          success: false,
          code: 'BUSINESS_NOT_STARTED',
          error: 'Please complete the previous business setup steps first.',
        },
        HttpStatus.BAD_REQUEST
      );
    }

    const country = dto.country.trim().toUpperCase();
    const street = dto.street.trim();
    const city = dto.city.trim();
    const region = dto.region.trim();
    const postalCode = (dto.postal_code || '').trim();
    if (!/^[A-Z]{2}$/.test(country) || !street || !city || !region) {
      throw new HttpException(
        {
          success: false,
          code: 'ADDRESS_INCOMPLETE',
          error: 'Please enter a valid country, street, city, and region.',
        },
        HttpStatus.BAD_REQUEST
      );
    }

    const businessName = (dto.name ?? biz.name ?? '').trim();
    if (businessName.length < 2) {
      throw new HttpException(
        {
          success: false,
          code: 'BUSINESS_NAME_REQUIRED',
          error: 'Please enter your business name before adding your address.',
        },
        HttpStatus.BAD_REQUEST
      );
    }

    const activities = normalizeBusinessActivities(biz.signup_activities) ?? [
      'store',
    ];
    const specs = resolveActivityLocationSpecs(activities);

    // Idempotent retry: if locations already exist, return them without duplicating.
    const existingLocations = this.mapLocations(biz.business_locations);
    if (existingLocations.length >= specs.length) {
      return {
        success: true,
        alreadyCreated: true,
        businessId: biz.id,
        locations: existingLocations,
      };
    }

    if (!biz.name.trim()) {
      await this.hasura.executeMutation(
        `mutation UpdateBusinessNameBeforeAddress($id: uuid!, $name: String!) {
          update_businesses_by_pk(pk_columns: { id: $id }, _set: { name: $name }) { id }
        }`,
        { id: biz.id, name: businessName }
      );
    }

    // Insert all locations atomically with the same business name and copied
    // addresses (business_locations.address_id has a unique index).
    const objects = specs.map((spec) => ({
      business_id: biz.id,
      name: businessName,
      location_type: 'office',
      is_primary: spec.isPrimary,
      is_restaurant: spec.isRestaurant,
      store_setup_completed: false,
      address: {
        data: {
          address_line_1: street,
          city,
          state: region,
          postal_code: postalCode,
          country,
          latitude: typeof dto.latitude === 'number' ? dto.latitude : null,
          longitude: typeof dto.longitude === 'number' ? dto.longitude : null,
          address_type: 'home',
        },
      },
    }));

    const inserted = await this.hasura.executeMutation<{
      insert_business_locations: {
        returning: Array<{
          id: string;
          name: string;
          address_id: string;
          is_restaurant: boolean;
          is_primary: boolean;
          store_setup_completed: boolean;
          hours_confirmed: boolean;
          commission_pricing_mode: string;
          address: {
            id: string;
            address_line_1: string;
            city: string;
            state: string;
            postal_code: string;
            country: string;
            latitude: number | null;
            longitude: number | null;
          } | null;
        }>;
      };
    }>(
      `mutation InsertOnboardingLocations($objects: [business_locations_insert_input!]!) {
        insert_business_locations(objects: $objects) {
          returning {
            id
            name
            address_id
            is_restaurant
            is_primary
            store_setup_completed
            hours_confirmed
            commission_pricing_mode
            address {
              id
              address_line_1
              city
              state
              postal_code
              country
              latitude
              longitude
            }
          }
        }
      }`,
      { objects }
    );

    const createdRows = inserted?.insert_business_locations?.returning ?? [];

    if (!user.country) {
      await this.hasura
        .executeMutation(
          `mutation SetUserCountryFromOnboarding($id: uuid!, $country: String!) {
            update_users_by_pk(pk_columns: { id: $id }, _set: { country: $country }) { id }
          }`,
          { id: userId, country }
        )
        .catch((err: unknown) => {
          this.logger.warn(
            `SetUserCountryFromOnboarding failed: ${err instanceof Error ? err.message : String(err)}`
          );
        });
    }

    await this.businessProvisioning
      .runPostCommitEffects({
        userId,
        entities: [{ type: 'business', id: biz.id }],
        businessLocations: createdRows.map((loc) => ({
          id: loc.id,
          addressId: loc.address_id,
          country,
          city,
        })),
        phoneNumber: user.phone_number,
        businessName,
        countryCode: country,
      })
      .catch((err: unknown) => {
        this.logger.warn(
          `onboarding postCommitEffects failed: ${err instanceof Error ? err.message : String(err)}`
        );
      });

    this.businessProvisioning.scheduleEnsureContract(biz.id);
    await this.catalogCache?.incrementGeneration('global').catch(() => undefined);

    return {
      success: true,
      alreadyCreated: false,
      businessId: biz.id,
      locations: this.mapLocations(createdRows),
    };
  }
}

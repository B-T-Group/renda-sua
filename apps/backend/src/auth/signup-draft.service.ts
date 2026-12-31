import {
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
} from '@nestjs/common';
import { randomBytes } from 'crypto';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import type { PersonaId } from '../users/persona.types';
import { Auth0Service } from './auth0.service';
import {
  isRestaurantOnly,
  mainInterestFromActivities,
  normalizeBusinessActivities,
  saveBusinessSignupActivities,
  type BusinessActivity,
} from './business-activities.util';
import type { SaveSignupDraftDto } from './dto/signup-draft.dto';
import { BusinessProvisioningService } from './provisioning/business-provisioning.service';
import { ReferralProvisioningService } from './provisioning/referral-provisioning.service';
import { SessionStoreService } from './session-store.service';

export const SIGNUP_DRAFT_TTL_SECONDS = 24 * 60 * 60; // 24 hours

export interface SignupDraftStoreLocation {
  street: string;
  city: string;
  region: string;
  postal_code?: string;
  latitude?: number;
  longitude?: number;
}

export interface SignupDraftCheckoutIntent {
  inventoryItemId: string;
  quantity?: number;
  variantId?: string;
  returnTo?: string;
}

function sanitizeCheckoutReturnTo(value?: string): string | undefined {
  const v = value?.trim();
  if (!v || !v.startsWith('/') || v.startsWith('//') || v.includes(String.fromCharCode(92))) return undefined;
  return v;
}

export interface SignupDraftData {
  id: string;
  persona: PersonaId;
  country: string;
  language?: string;
  activities?: BusinessActivity[];
  businessName?: string;
  storeLocation?: SignupDraftStoreLocation;
  agentFocus?: 'delivery' | 'commercial' | 'both';
  referralCode?: string;
  acceptedTerms?: boolean;
  typedEmail?: string;
  checkoutIntent?: SignupDraftCheckoutIntent;
  createdAt: number;
  updatedAt: number;
  completedUserId?: string;
  completedBusinessId?: string;
  completedProvider?: string;
  completedProviderSub?: string;
}

@Injectable()
export class SignupDraftService {
  private readonly logger = new Logger(SignupDraftService.name);

  constructor(
    private readonly sessionStore: SessionStoreService,
    private readonly hasura: HasuraSystemService,
    private readonly auth0: Auth0Service,
    private readonly businessProvisioning: BusinessProvisioningService,
    private readonly referralProvisioning: ReferralProvisioningService
  ) {}

  private generateDraftId(): string {
    return randomBytes(24).toString('base64url');
  }

  async saveDraft(
    dto: SaveSignupDraftDto
  ): Promise<{ draftId: string; expiresAt: string; draft: SignupDraftData }> {
    const now = Date.now();
    const existing = dto.draftId ? await this.getDraft(dto.draftId) : null;
    if (existing?.completedUserId) {
      return {
        draftId: existing.id,
        expiresAt: new Date(existing.updatedAt + 600_000).toISOString(),
        draft: existing,
      };
    }
    const id = existing?.id || this.generateDraftId();
    const activities =
      dto.persona === 'business'
        ? normalizeBusinessActivities(dto.activities)
        : undefined;
    const businessName =
      dto.persona === 'business'
        ? dto.businessName?.trim() || undefined
        : undefined;
    const storeLocation =
      dto.persona === 'business' && dto.storeLocation
        ? {
            street: dto.storeLocation.street.trim(),
            city: dto.storeLocation.city.trim(),
            region: dto.storeLocation.region.trim(),
            ...(dto.storeLocation.postal_code?.trim()
              ? { postal_code: dto.storeLocation.postal_code.trim() }
              : {}),
            ...(typeof dto.storeLocation.latitude === 'number'
              ? { latitude: dto.storeLocation.latitude }
              : {}),
            ...(typeof dto.storeLocation.longitude === 'number'
              ? { longitude: dto.storeLocation.longitude }
              : {}),
          }
        : undefined;

    const draft: SignupDraftData = {
      id,
      persona: dto.persona,
      country: dto.country.trim().toUpperCase(),
      language: dto.language?.trim() || existing?.language,
      activities,
      businessName,
      storeLocation,
      agentFocus: dto.persona === 'agent' ? dto.agentFocus : undefined,
      referralCode: dto.referralCode?.trim().toUpperCase() || undefined,
      acceptedTerms:
        dto.acceptedTerms !== undefined
          ? dto.acceptedTerms
          : existing?.acceptedTerms,
      checkoutIntent: dto.checkoutIntent
        ? {
            inventoryItemId: dto.checkoutIntent.inventoryItemId.trim(),
            ...(typeof dto.checkoutIntent.quantity === 'number'
              ? { quantity: dto.checkoutIntent.quantity }
              : {}),
            ...(dto.checkoutIntent.variantId?.trim()
              ? { variantId: dto.checkoutIntent.variantId.trim() }
              : {}),
            ...(sanitizeCheckoutReturnTo(dto.checkoutIntent.returnTo)
              ? { returnTo: sanitizeCheckoutReturnTo(dto.checkoutIntent.returnTo) }
              : {}),
          }
        : existing?.checkoutIntent,
      typedEmail:
        dto.typedEmail !== undefined
          ? dto.typedEmail.trim().toLowerCase() || undefined
          : existing?.typedEmail,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      completedUserId: existing?.completedUserId,
      completedBusinessId: existing?.completedBusinessId,
    };

    await this.sessionStore.putSignupDraft(
      id,
      JSON.stringify(draft),
      SIGNUP_DRAFT_TTL_SECONDS
    );

    return {
      draftId: id,
      expiresAt: new Date(now + SIGNUP_DRAFT_TTL_SECONDS * 1000).toISOString(),
      draft,
    };
  }

  async getDraft(draftId: string | undefined | null): Promise<SignupDraftData | null> {
    const clean = (draftId || '').trim();
    if (!clean || !/^[A-Za-z0-9_-]{16,64}$/.test(clean)) return null;
    const raw = await this.sessionStore.getSignupDraft(clean);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as SignupDraftData;
      if (!parsed || typeof parsed !== 'object' || !parsed.persona) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  async markDraftCompleted(
    draftId: string,
    userId: string,
    businessId?: string,
    identity?: { provider: string; providerSub: string }
  ): Promise<void> {
    const draft = await this.getDraft(draftId);
    if (!draft) return;
    draft.completedUserId = userId;
    if (businessId) draft.completedBusinessId = businessId;
    if (identity?.provider && identity.providerSub) {
      draft.completedProvider = identity.provider;
      draft.completedProviderSub = identity.providerSub;
    }
    draft.updatedAt = Date.now();
    // Keep briefly (10 min) so the same social identity can retry after callback.
    await this.sessionStore.putSignupDraft(draftId, JSON.stringify(draft), 600);
  }

  async deleteDraft(draftId: string | undefined | null): Promise<void> {
    const clean = (draftId || '').trim();
    if (!clean) return;
    await this.sessionStore.deleteSignupDraft(clean);
  }

  async hasUserBusiness(userId: string): Promise<{ id: string; name: string } | null> {
    const res = await this.hasura.executeQuery<{
      businesses: Array<{ id: string; name: string }>;
    }>(
      `query CheckUserBusiness($userId: uuid!) {
        businesses(where: { user_id: { _eq: $userId } }, limit: 1) {
          id
          name
        }
      }`,
      { userId }
    );
    return res?.businesses?.[0] ?? null;
  }

  /**
   * Applies the business information from a signup draft to an already-signed-in
   * user after they confirm "Add [Business name] to your account?".
   * Never overwrites an existing business.
   */
  async applyBusinessDraftToUser(
    userId: string,
    draftId: string,
    auth0Sub?: string
  ): Promise<
    | {
        success: true;
        business: { id: string; name: string };
        locationId: string | null;
      }
    | {
        success: false;
        code: 'BUSINESS_ALREADY_EXISTS';
        existingBusiness: { id: string; name: string };
      }
  > {
    const draft = await this.getDraft(draftId);
    if (
      !draft ||
      draft.completedUserId ||
      draft.persona !== 'business' ||
      !draft.businessName
    ) {
      throw new HttpException(
        {
          success: false,
          code: 'DRAFT_NOT_FOUND',
          error: 'Signup draft expired or has no business details',
        },
        HttpStatus.NOT_FOUND
      );
    }

    const existingBusiness = await this.hasUserBusiness(userId);
    if (existingBusiness) {
      await this.deleteDraft(draftId);
      return {
        success: false,
        code: 'BUSINESS_ALREADY_EXISTS',
        existingBusiness,
      };
    }

    const activities = draft.activities ?? ['store'];
    const mainInterest = mainInterestFromActivities(activities);
    const isRestaurant = isRestaurantOnly(activities);
    const referral = await this.referralProvisioning.resolveSignupReferral(
      ['business'],
      draft.referralCode
    );
    const referralFields =
      this.referralProvisioning.getBusinessInsertReferralFields(referral);

    const store = draft.storeLocation;
    const locName = store?.city
      ? `${draft.businessName} - ${store.city}`
      : draft.businessName;

    const mutation = store
      ? `mutation ApplyBusinessDraftWithLocation(
          $userId: uuid!,
          $name: String!,
          $mainInterest: business_main_interest_enum!,
          $mainInterestConfirmedAt: timestamptz!,
          $refAgentId: uuid,
          $refBusinessId: uuid,
          $refCode: String,
          $refAt: timestamptz,
          $locName: String!,
          $isRestaurant: Boolean!,
          $line1: String!,
          $city: String!,
          $state: String!,
          $postal: String!,
          $country: String!,
          $lat: numeric,
          $lng: numeric
        ) {
          insert_businesses_one(object: {
            user_id: $userId,
            name: $name,
            main_interest: $mainInterest,
            main_interest_confirmed_at: $mainInterestConfirmedAt,
            referred_by_agent_id: $refAgentId,
            referred_by_business_id: $refBusinessId,
            referral_code_used: $refCode,
            referral_applied_at: $refAt,
            business_locations: {
              data: [{
                name: $locName,
                location_type: "office",
                is_primary: true,
                is_restaurant: $isRestaurant,
                store_setup_completed: false,
                address: {
                  data: {
                    address_line_1: $line1,
                    city: $city,
                    state: $state,
                    postal_code: $postal,
                    country: $country,
                    latitude: $lat,
                    longitude: $lng,
                    address_type: "home"
                  }
                }
              }]
            }
          }) {
            id
            name
            business_locations {
              id
              address_id
            }
          }
        }`
      : `mutation ApplyBusinessDraftNoLocation(
          $userId: uuid!,
          $name: String!,
          $mainInterest: business_main_interest_enum!,
          $mainInterestConfirmedAt: timestamptz!,
          $refAgentId: uuid,
          $refBusinessId: uuid,
          $refCode: String,
          $refAt: timestamptz
        ) {
          insert_businesses_one(object: {
            user_id: $userId,
            name: $name,
            main_interest: $mainInterest,
            main_interest_confirmed_at: $mainInterestConfirmedAt,
            referred_by_agent_id: $refAgentId,
            referred_by_business_id: $refBusinessId,
            referral_code_used: $refCode,
            referral_applied_at: $refAt
          }) {
            id
            name
            business_locations {
              id
              address_id
            }
          }
        }`;

    const vars: Record<string, unknown> = {
      userId,
      name: draft.businessName,
      mainInterest,
      mainInterestConfirmedAt: new Date().toISOString(),
      refAgentId: referralFields.business_referral_agent_id ?? null,
      refBusinessId: referralFields.business_referral_business_id ?? null,
      refCode: referralFields.business_referral_code_used ?? null,
      refAt: referralFields.business_referral_code_used ? new Date().toISOString() : null,
    };
    if (store) {
      vars.locName = locName;
      vars.isRestaurant = isRestaurant;
      vars.line1 = store.street;
      vars.city = store.city;
      vars.state = store.region;
      vars.postal = store.postal_code || '';
      vars.country = draft.country;
      vars.lat = store.latitude ?? null;
      vars.lng = store.longitude ?? null;
    }

    const res = await this.hasura.executeMutation<{
      insert_businesses_one: {
        id: string;
        name: string;
        business_locations: Array<{ id: string; address_id: string }>;
      };
    }>(mutation, vars);

    const created = res.insert_businesses_one;
    const primaryLoc = created.business_locations?.[0];

    await saveBusinessSignupActivities(
      this.hasura,
      created.id,
      activities,
      (msg) => this.logger.warn('applyBusinessDraft signup_activities failed: ' + msg)
    );

    await this.businessProvisioning
      .runPostCommitEffects({
        userId,
        entities: [{ type: 'business', id: created.id }],
        businessLocation: primaryLoc
          ? {
              id: primaryLoc.id,
              addressId: primaryLoc.address_id,
              country: draft.country,
              city: store?.city || '',
            }
          : undefined,
        phoneNumber: null,
        businessName: created.name,
        countryCode: draft.country,
      })
      .catch((err) => {
        this.logger.warn(`applyBusinessDraft postCommitEffects failed: ${err?.message}`);
      });

    if (auth0Sub) {
      const personas = await this.loadUserPersonas(userId);
      const merged = personas.includes('business') ? personas : [...personas, 'business'];
      await this.auth0
        .setRendasuaUserMetadata({
          auth0Sub,
          userId,
          defaultRole: 'business',
          allowedRoles: [...new Set(['user', ...merged])],
        })
        .catch((err: unknown) => {
          const msg = err instanceof Error ? err.message : String(err);
          this.logger.warn(`applyBusinessDraft Auth0 metadata sync failed: ${msg}`);
        });
    }

    await this.deleteDraft(draftId);

    return {
      success: true,
      business: { id: created.id, name: created.name },
      locationId: primaryLoc?.id ?? null,
    };
  }

  private async loadUserPersonas(userId: string): Promise<PersonaId[]> {
    const res = await this.hasura.executeQuery<{
      users_by_pk: {
        client?: { id: string } | null;
        agent?: { id: string } | null;
        business?: { id: string } | null;
      } | null;
    }>(
      `query LoadPersonasForDraft($id: uuid!) {
        users_by_pk(id: $id) {
          client { id }
          agent { id }
          business { id }
        }
      }`,
      { id: userId }
    );
    const u = res?.users_by_pk;
    const out: PersonaId[] = [];
    if (u?.client?.id) out.push('client');
    if (u?.agent?.id) out.push('agent');
    if (u?.business?.id) out.push('business');
    return out;
  }
}

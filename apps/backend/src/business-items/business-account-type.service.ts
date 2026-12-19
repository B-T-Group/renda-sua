import {
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { MerchantAgreementProviderService } from '../business-contracts/merchant-agreement-provider.service';
import { HasuraSystemService } from '../hasura/hasura-system.service';
import {
  BusinessAccountType,
  getAccountTypePlansForCountry,
  getDefaultItemCommissionPercent,
  getDefaultRestaurantCommissionPercent,
} from '../commissions/business-account-type';
import { CommissionConfigService } from '../commissions/commission-config.service';

@Injectable()
export class BusinessAccountTypeService {
  constructor(
    private readonly hasuraSystemService: HasuraSystemService,
    private readonly agreementProvider: MerchantAgreementProviderService,
    @Optional() private readonly commissionConfigService?: CommissionConfigService
  ) {}

  async getBusinessByUserId(userId: string) {
    const query = `
      query GetBusinessAccountType($userId: uuid!) {
        businesses(where: { user_id: { _eq: $userId } }, limit: 1) {
          id
          account_type
          account_type_locked_until
          business_locations(
            where: { is_active: { _eq: true } }
            order_by: { is_primary: desc }
            limit: 1
          ) {
            is_restaurant
          }
        }
      }
    `;
    const result = await this.hasuraSystemService.executeQuery(query, { userId });
    return result.businesses?.[0] ?? null;
  }

  async getBusinessById(businessId: string) {
    const query = `
      query GetBusinessAccountTypeById($id: uuid!) {
        businesses_by_pk(id: $id) {
          id
          account_type
          account_type_locked_until
          business_locations(
            where: { is_active: { _eq: true } }
            order_by: { is_primary: desc }
            limit: 1
          ) {
            is_restaurant
          }
        }
      }
    `;
    const result = await this.hasuraSystemService.executeQuery(query, { id: businessId });
    return result.businesses_by_pk ?? null;
  }

  async getCurrentForUser(userId: string) {
    const business = await this.getBusinessByUserId(userId);
    if (!business) {
      throw new NotFoundException('Business not found for this user');
    }
    return this.buildResponse(business);
  }

  private async buildResponse(business: {
    id?: string;
    account_type?: string;
    account_type_locked_until?: string | null;
    business_locations?: Array<{ is_restaurant?: boolean | null }> | null;
  }) {
    const countryCode = business.id
      ? await this.agreementProvider.getBusinessCountryCode(business.id)
      : null;
    const isRestaurant = business.business_locations?.[0]?.is_restaurant === true;
    const rates = this.commissionConfigService
      ? await this.commissionConfigService.getRatesForCountry(countryCode)
      : {
          itemPercent: getDefaultItemCommissionPercent(countryCode),
          restaurantPercent: getDefaultRestaurantCommissionPercent(),
        };
    const commissionPercentage = isRestaurant
      ? rates.restaurantPercent
      : rates.itemPercent;
    return {
      accountType: BusinessAccountType.STANDARD,
      commissionPercentage,
      // All fulfillment types share the same commission rate.
      pickupCommissionPercentage: commissionPercentage,
      itemCommissionPercentage: rates.itemPercent,
      restaurantCommissionPercentage: rates.restaurantPercent,
      isRestaurant,
      lockedUntil: null,
      countryCode,
      plans: getAccountTypePlansForCountry(countryCode, rates.itemPercent),
    };
  }
}

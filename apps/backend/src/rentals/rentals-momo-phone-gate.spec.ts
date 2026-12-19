jest.mock('../notifications/notifications.service', () => ({
  NotificationsService: class NotificationsService {},
}));
import { HttpException } from '@nestjs/common';
import {
  fetchStripeEnabledCountries,
  isLocationPurchaseEnabled,
} from '../inventory-items/inventory-catalog-eligibility.util';
import { RentalsService } from './rentals.service';

jest.mock('../inventory-items/inventory-catalog-eligibility.util', () => ({
  fetchStripeEnabledCountries: jest.fn(),
  isLocationPurchaseEnabled: jest.fn(),
}));

type RentalsPhoneGateHarness = {
  assertListingBookable: (listing: unknown) => Promise<void>;
  assertListingActiveAndApproved: (listing: unknown) => void;
  assertListingLocationPaymentsEnabled: (listing: unknown) => Promise<void>;
  filterListingsByPaymentsEnabled: (rows: unknown[]) => Promise<unknown[]>;
  hasuraSystemService: unknown;
};

describe('RentalsService location eligibility (no upfront MoMo phone gate)', () => {
  const fetchStripe = fetchStripeEnabledCountries as jest.MockedFunction<
    typeof fetchStripeEnabledCountries
  >;
  const purchaseEnabled = isLocationPurchaseEnabled as jest.MockedFunction<
    typeof isLocationPurchaseEnabled
  >;

  beforeEach(() => {
    jest.clearAllMocks();
    fetchStripe.mockResolvedValue(['CA']);
  });

  function harness(): RentalsPhoneGateHarness {
    const service = Object.create(
      RentalsService.prototype
    ) as RentalsPhoneGateHarness;
    service.hasuraSystemService = {};
    return service;
  }

  it('allows booking when MoMo location has a country even if payout phone is unconfirmed', async () => {
    const service = harness();
    purchaseEnabled.mockReturnValue(true);
    await expect(
      service.assertListingLocationPaymentsEnabled({
        business_location: {
          address: { country: 'CM' },
          mobile_payment_phone: { is_verified: false },
        },
      })
    ).resolves.toBeUndefined();
    expect(purchaseEnabled).toHaveBeenCalledWith(
      {
        address: { country: 'CM' },
        mobile_payment_phone: { is_verified: false },
      },
      ['CA']
    );
  });

  it('blocks booking when location lacks country eligibility', async () => {
    const service = harness();
    purchaseEnabled.mockReturnValue(false);
    await expect(
      service.assertListingLocationPaymentsEnabled({
        business_location: {
          address: { country: null },
          mobile_payment_phone: null,
        },
      })
    ).rejects.toBeInstanceOf(HttpException);
  });

  it('keeps public listings with unconfirmed MoMo phones and filters out listings without a country', async () => {
    const service = harness();
    purchaseEnabled.mockImplementation((location) => {
      return Boolean(location?.address?.country?.trim());
    });
    const rows = [
      {
        id: 'momo-unconfirmed',
        business_location: {
          mobile_payment_phone: { is_verified: false },
          address: { country: 'CM' },
        },
      },
      {
        id: 'no-country',
        business_location: {
          mobile_payment_phone: null,
          address: { country: '' },
        },
      },
    ];
    const filtered = (await service.filterListingsByPaymentsEnabled(
      rows
    )) as Array<{ id: string }>;
    expect(filtered.map((r) => r.id)).toEqual(['momo-unconfirmed']);
  });

  it('assertListingBookable checks location eligibility after active checks', async () => {
    const service = harness();
    service.assertListingActiveAndApproved = jest.fn();
    purchaseEnabled.mockReturnValue(false);
    await expect(
      service.assertListingBookable({
        is_active: true,
        moderation_status: 'approved',
        rental_item: {
          is_active: true,
          business: { can_accept_orders: true },
        },
        business_location: {
          is_active: true,
          address: { country: null },
          mobile_payment_phone: null,
        },
      })
    ).rejects.toBeInstanceOf(HttpException);
    expect(service.assertListingActiveAndApproved).toHaveBeenCalled();
  });
});

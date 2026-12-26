import { describe, expect, it } from 'vitest';
import { basicsLocationPatch, createLocationPayload } from './locationWritePayload';

const addressForm = {
  address_line_1: 'Rue Joss',
  city: 'Douala',
  state: 'LT',
};

describe('location write payloads', () => {
  it('does not turn off Stripe auto-payout when creating a location', () => {
    const payload = createLocationPayload({
      name: 'Akwa',
      isStripeRail: true,
      phone: '+14165550100',
      mobilePaymentPhoneId: null,
      addressForm,
    });
    expect(payload.auto_withdraw_commissions).toBeUndefined();
    expect(payload.phone).toBe('+14165550100');
  });

  it('opts a Mobile Money location into automatic payout', () => {
    const payload = createLocationPayload({
      name: 'Akwa',
      isStripeRail: false,
      phone: '',
      mobilePaymentPhoneId: 'phone-1',
      addressForm,
    });
    expect(payload.auto_withdraw_commissions).toBe(true);
    expect(payload.mobile_payment_phone_id).toBe('phone-1');
  });

  it('does not clear Stripe auto-payout when saving the location name', () => {
    const payload = basicsLocationPatch({
      name: 'Akwa',
      email: '',
      logoUrl: '',
      isStripeRail: true,
      phone: '+14165550100',
    });
    expect(payload).toEqual({
      name: 'Akwa',
      email: undefined,
      logo_url: null,
      phone: '+14165550100',
    });
    expect(payload.auto_withdraw_commissions).toBeUndefined();
  });

  it('forwards is_restaurant, commission_pricing_mode, and operating_hours on create when provided', () => {
    const payload = createLocationPayload({
      name: 'Bonapriso',
      isStripeRail: false,
      phone: '',
      mobilePaymentPhoneId: 'phone-1',
      addressForm,
      isRestaurant: true,
      commissionPricingMode: 'included_in_price',
      operatingHours: {
        monday: { open: '09:00', close: '21:00' },
        sunday: { closed: true },
      },
    });
    expect(payload.is_restaurant).toBe(true);
    expect(payload.commission_pricing_mode).toBe('included_in_price');
    expect(payload.operating_hours).toEqual({
      monday: { open: '09:00', close: '21:00' },
      sunday: { closed: true },
    });
  });

  it('omits operating_hours on create when Set later is chosen', () => {
    const payload = createLocationPayload({
      name: 'Bonapriso',
      isStripeRail: true,
      phone: '+14165550100',
      mobilePaymentPhoneId: null,
      addressForm,
      isRestaurant: false,
      commissionPricingMode: 'added_to_price',
      operatingHours: undefined,
    });
    expect(payload.is_restaurant).toBe(false);
    expect(payload.commission_pricing_mode).toBe('added_to_price');
    expect(payload.operating_hours).toBeUndefined();
  });
});

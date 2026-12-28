import { describe, expect, it } from 'vitest';
import {
  eligibilityFromBoostError,
  shouldSuggestBoost,
  type BoostEligibility,
} from './boostEligibility';

const eligible: BoostEligibility = {
  eligible: true,
  reason: null,
  reasons: [],
  itemCount: 6,
  minItemsRequired: 5,
  country: 'CM',
  paymentSupported: true,
  suggestPromoteNoRecentSales: true,
};

describe('boostEligibility helpers', () => {
  it('suggests a boost only when the business is eligible and has no recent sales', () => {
    expect(shouldSuggestBoost(eligible)).toBe(true);
    expect(shouldSuggestBoost({ ...eligible, suggestPromoteNoRecentSales: false })).toBe(
      false
    );
    expect(shouldSuggestBoost({ ...eligible, eligible: false })).toBe(false);
    expect(shouldSuggestBoost(undefined)).toBe(false);
  });

  it('maps server boost rejection codes from either error shape', () => {
    expect(
      eligibilityFromBoostError({
        response: {
          data: { code: 'BOOST_NOT_ENOUGH_ITEMS', itemCount: 3, minItemsRequired: 5 },
        },
      })
    ).toEqual(
      expect.objectContaining({
        eligible: false,
        reason: 'not_enough_items',
        itemCount: 3,
        paymentSupported: true,
      })
    );
    expect(
      eligibilityFromBoostError({
        data: { errorCode: 'BOOST_PAYMENT_COUNTRY_UNSUPPORTED' },
      })
    ).toEqual(
      expect.objectContaining({
        reason: 'payment_country_unsupported',
        paymentSupported: false,
        itemCount: 0,
        minItemsRequired: 5,
      })
    );
    expect(eligibilityFromBoostError({ code: 'OTHER' })).toBeNull();
  });
});

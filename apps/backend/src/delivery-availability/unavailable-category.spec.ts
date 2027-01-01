import {
  DeliveryUnavailableReason,
  toDeliveryUnavailableCategory,
  toPublicDeliveryAvailability,
} from './delivery-availability.types';

describe('delivery availability client-safe category', () => {
  it('maps radius failures to out_of_range', () => {
    expect(
      toDeliveryUnavailableCategory(DeliveryUnavailableReason.DELIVERY_RADIUS_EXCEEDED)
    ).toBe('out_of_range');
  });

  it('maps missing agents to no_agent', () => {
    expect(
      toDeliveryUnavailableCategory(DeliveryUnavailableReason.NO_ELIGIBLE_AGENT)
    ).toBe('no_agent');
  });

  it('maps every other reason to unavailable', () => {
    for (const reason of [
      DeliveryUnavailableReason.SERVICE_AREA_DISABLED,
      DeliveryUnavailableReason.MERCHANT_CLOSED,
      DeliveryUnavailableReason.MISSING_PICKUP_COORDS,
      DeliveryUnavailableReason.EVALUATION_ERROR,
      null,
    ]) {
      expect(toDeliveryUnavailableCategory(reason)).toBe('unavailable');
    }
  });

  it('adds the category only when unavailable and never exposes the rule id', () => {
    const unavailable = toPublicDeliveryAvailability({
      available: false,
      estimatedDeliveryMinutes: null,
      reason: DeliveryUnavailableReason.DELIVERY_RADIUS_EXCEEDED,
      ruleId: 'fee-derived-range',
    });
    expect(unavailable).toEqual({
      available: false,
      estimated_delivery_minutes: null,
      unavailable_category: 'out_of_range',
    });
    expect(JSON.stringify(unavailable)).not.toContain('fee-derived-range');

    const available = toPublicDeliveryAvailability({
      available: true,
      estimatedDeliveryMinutes: 25,
      reason: null,
      ruleId: null,
    });
    expect(available).toEqual({ available: true, estimated_delivery_minutes: 25 });
  });
});

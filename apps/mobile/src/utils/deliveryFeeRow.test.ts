import { describe, expect, it } from 'vitest';
import { shouldShowDeliveryFeeRow } from './deliveryFeeRow';

describe('shouldShowDeliveryFeeRow', () => {
  it('hides the row when delivery is 0', () => {
    expect(shouldShowDeliveryFeeRow(0)).toBe(false);
    expect(shouldShowDeliveryFeeRow(null)).toBe(false);
    expect(shouldShowDeliveryFeeRow(undefined)).toBe(false);
    expect(shouldShowDeliveryFeeRow(0.001)).toBe(false);
  });

  it('shows the row when there is a delivery fee', () => {
    expect(shouldShowDeliveryFeeRow(5.99)).toBe(true);
    expect(shouldShowDeliveryFeeRow(1000)).toBe(true);
  });

  it('keeps the row while the fee is unknown or failed', () => {
    expect(shouldShowDeliveryFeeRow(0, { loading: true })).toBe(true);
    expect(shouldShowDeliveryFeeRow(0, { pending: true })).toBe(true);
    expect(shouldShowDeliveryFeeRow(0, { error: true })).toBe(true);
  });

  it('keeps waived or discounted-to-zero delivery visible', () => {
    expect(shouldShowDeliveryFeeRow(0, { waived: true })).toBe(true);
    expect(shouldShowDeliveryFeeRow(0, { fullBefore: 5.99 })).toBe(true);
    expect(shouldShowDeliveryFeeRow(0, { fullBefore: 0 })).toBe(false);
  });
});

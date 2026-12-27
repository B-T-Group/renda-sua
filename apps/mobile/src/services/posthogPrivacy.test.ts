import { describe, expect, it } from 'vitest';
import {
  safeAnalyticsId,
  sanitizeAnalyticsProperties,
} from './posthogPrivacy';

describe('posthogPrivacy', () => {
  it('drops emails, phones, JWTs, bearer tokens, and geo keys', () => {
    expect(
      sanitizeAnalyticsProperties({
        orderId: '550e8400-e29b-41d4-a716-446655440000',
        email: 'person@example.com',
        phone_number: '+237612345678',
        latitude: 3.86,
        longitude: 11.52,
        hint: 'Bearer abc.def.ghi',
        payload: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.aaa.bbb',
        safe: 'checkout',
      })
    ).toEqual({
      orderId: '550e8400-e29b-41d4-a716-446655440000',
      safe: 'checkout',
    });
  });

  it('strips query strings from URLs and drops Luhn card numbers', () => {
    expect(
      sanitizeAnalyticsProperties({
        href: 'https://rendasua.com/items/1?utm=spring',
        leaked: 'https://rendasua.com/items/1?email=person@example.com',
        reference: 4242424242424242,
        amount: 10700,
      })
    ).toEqual({
      href: 'https://rendasua.com/items/1',
      amount: 10700,
    });
  });

  it('rejects personal identifiers and keeps opaque UUIDs', () => {
    expect(safeAnalyticsId('550e8400-e29b-41d4-a716-446655440000')).toBe(
      '550e8400-e29b-41d4-a716-446655440000'
    );
    expect(safeAnalyticsId('person@example.com')).toBeUndefined();
    expect(safeAnalyticsId('+237612345678')).toBeUndefined();
    expect(safeAnalyticsId('user-1')).toBe('user-1');
  });
});

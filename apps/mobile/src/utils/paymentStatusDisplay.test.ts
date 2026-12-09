import { describe, expect, it } from 'vitest';
import { normalizePaymentStatus, paymentPillLabel, paymentPillTone } from './paymentStatusDisplay';

const t = (key: string, fallback: string) => (key === 'common.paymentStatus.paid' ? 'Paid' : fallback);

describe('paymentStatusDisplay', () => {
  it('maps provider synonyms onto paid', () => {
    for (const s of ['completed', 'captured', 'PAID', 'succeeded']) {
      expect(normalizePaymentStatus(s)).toBe('paid');
      expect(paymentPillLabel(s, t)).toBe('Paid');
      expect(paymentPillTone(s)).toBe('success');
    }
  });

  it('never shows a raw snake_case status', () => {
    expect(paymentPillLabel('partially_refunded', t)).toBe('Partially refunded');
    expect(paymentPillLabel(null, t)).toBe('—');
  });

  it('gives refunds and holds a calm tone, failures an error tone', () => {
    expect(paymentPillTone('refunded')).toBe('info');
    expect(paymentPillTone('authorized')).toBe('info');
    expect(paymentPillTone('failed')).toBe('error');
    expect(paymentPillTone('pending')).toBe('warning');
    expect(paymentPillTone('cancelled')).toBe('neutral');
  });
});

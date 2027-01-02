import { describe, expect, it } from 'vitest';
import {
  completeDeliveryCopy,
  completeDeliveryPaidBy,
  hasPendingDoorstepRequest,
  isCompleteDeliveryDone,
  maskDoorstepPhone,
} from './completeDelivery';

const base = {
  payment_method: 'cash_at_delivery',
  current_status: 'out_for_delivery',
  payment_status: 'pending',
  client_cash_to_collect: 12500,
  currency: 'XAF',
};

describe('complete delivery helpers', () => {
  it('detects a pending doorstep request only while the order is unpaid', () => {
    expect(hasPendingDoorstepRequest({ ...base, cash_delivery_pending_mobile_payment: { initiated_by: 'agent' } })).toBe(true);
    expect(hasPendingDoorstepRequest(base)).toBe(false);
    expect(
      hasPendingDoorstepRequest({
        ...base,
        current_status: 'complete',
        payment_status: 'paid',
        cash_delivery_pending_mobile_payment: { initiated_by: 'agent' },
      })
    ).toBe(false);
  });

  it('treats complete or paid orders as done, never failed ones', () => {
    expect(isCompleteDeliveryDone(base)).toBe(false);
    expect(isCompleteDeliveryDone({ ...base, current_status: 'complete' })).toBe(true);
    expect(isCompleteDeliveryDone({ ...base, payment_status: 'paid' })).toBe(true);
    expect(isCompleteDeliveryDone({ ...base, cash_collected_at: '2027-01-01T20:00:00Z' })).toBe(true);
    expect(isCompleteDeliveryDone({ ...base, current_status: 'failed' })).toBe(false);
  });

  it('labels the payment method on the completed state', () => {
    expect(completeDeliveryPaidBy({ ...base, cash_collected_at: '2027-01-01T20:00:00Z' })).toBe('cash');
    expect(completeDeliveryPaidBy({ ...base, payment_status: 'paid' })).toBe('mobileMoney');
    expect(completeDeliveryPaidBy({ ...base, cash_collected_at: 'x' }, true)).toBe('cash');
  });

  it('masks phone numbers', () => {
    expect(maskDoorstepPhone('+237690004521')).toBe('+237 ••• •• 4521');
    expect(maskDoorstepPhone('')).toBeNull();
  });

  it('uses the approved EN and FR copy with French typography', () => {
    const en = completeDeliveryCopy('en');
    expect(en.button).toBe('Complete delivery');
    expect(en.confirmCashTitle('12,500\u00A0FCFA')).toBe('Confirm 12,500\u00A0FCFA received?');
    const fr = completeDeliveryCopy('fr');
    expect(fr.button).toBe('Terminer la livraison');
    expect(fr.howPaying).toBe('Comment le client paie-t-il\u00A0?');
    expect(fr.confirmCashTitle('12\u202F500\u00A0FCFA')).toContain('\u00A0?');
    for (const v of Object.values(fr)) {
      if (typeof v === 'string') expect(v.includes("'")).toBe(false);
    }
  });
});

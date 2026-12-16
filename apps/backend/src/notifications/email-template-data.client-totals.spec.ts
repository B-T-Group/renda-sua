import { buildResendTemplateVariables } from './email-template-data';
import type { NotificationData } from './notification-types';

const base = {
  orderId: 'o1',
  orderNumber: '50935049',
  clientName: 'Client',
  businessName: 'Le Taliet',
  orderStatus: 'pending',
  orderItems: [],
  subtotal: 39.2,
  deliveryFee: 0,
  taxAmount: 0,
  serviceFee: 0.99,
  totalAmount: 40.19,
  currency: 'CAD',
  deliveryAddress: 'Montréal',
  clientTotals: { taxTotal: 6.02, totalPaid: 46.21 },
} as unknown as NotificationData;

describe('client order-created email totals', () => {
  it('shows the combined tax and the total incl. tax the client paid', () => {
    const v = buildResendTemplateVariables(base, 'client', 'en', { clientPaidTotals: true });
    expect(v.taxAmount).toBe(6.02);
    expect(v.totalAmount).toBe(46.21);
  });

  it('other client emails keep the ledger amounts', () => {
    const v = buildResendTemplateVariables(base, 'client', 'en');
    expect(v.taxAmount).toBe(0);
    expect(v.totalAmount).toBe(40.19);
  });

  it('business emails never get the client totals', () => {
    const v = buildResendTemplateVariables(base, 'business', 'en', { clientPaidTotals: true });
    expect(v.totalAmount).not.toBe(46.21);
  });
});

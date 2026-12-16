import { buildResendTemplateVariables } from './email-template-data';
import type { NotificationData } from './notification-types';

const base: NotificationData = {
  orderId: 'o1',
  orderNumber: '50935049',
  clientName: 'Ann',
  businessName: 'Le Taliet',
  orderStatus: 'pending',
  orderItems: [{ name: 'Foutou', quantity: 1, unitPrice: 39.2, totalPrice: 39.2 }],
  subtotal: 39.2,
  deliveryFee: 0,
  taxAmount: 0,
  serviceFee: 0.99,
  totalAmount: 40.19,
  currency: 'CAD',
  deliveryAddress: '',
};

describe('business order emails never include the client service fee', () => {
  it('legacy order: business sees the item subtotal', () => {
    const v = buildResendTemplateVariables(base, 'business', 'en');
    expect(v.SERVICE_FEE_ROW_HTML).toBe('');
    expect(v.subtotal).toBe(39.2);
    expect(v.totalAmount).toBe(39.2);
    expect(v.deliveryFee).toBe(0);
  });

  it('net-priced order: business sees its own price plus item tax', () => {
    const v = buildResendTemplateVariables(
      {
        ...base,
        pricingVersion: 2,
        merchantItemsSubtotal: 35,
        itemTaxAmount: 5.24,
        subtotal: 39.2,
        orderItems: [
          { name: 'Foutou', quantity: 1, unitPrice: 39.2, totalPrice: 39.2, merchantUnitPrice: 35 },
        ],
      },
      'business',
      'fr'
    );
    expect(v.SERVICE_FEE_ROW_HTML).toBe('');
    expect(v.DELIVERY_FEE_ROW_HTML).toBe('');
    expect(v.subtotal).toBe(35);
    expect(v.totalAmount).toBe(40.24);
    expect(String(v.ORDER_ITEMS_HTML)).toContain('35');
  });

  it('client email is unchanged', () => {
    const v = buildResendTemplateVariables({ ...base, deliveryFee: 3 }, 'client', 'en');
    expect(String(v.SERVICE_FEE_ROW_HTML)).toContain('Service fee');
    expect(String(v.DELIVERY_FEE_ROW_HTML)).toContain('Delivery Fee');
    expect(v.totalAmount).toBe(40.19);
  });
});

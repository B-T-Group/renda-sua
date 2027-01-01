import { describe, expect, it } from 'vitest';
import { resolveAgentOrderPrimaryCta } from './resolveAgentOrderPrimaryCta';
import {
  canRequestCashDeliveryMobileMoney,
  cashCollectionCopy,
  formatCashAmount,
} from './cashAtDelivery';
import { orderNeedsPayAtDeliveryAgentActions } from './orderPaymentAgentActions';

describe('Cash at Delivery doorstep choices', () => {
  const order = {
    payment_method: 'cash_at_delivery',
    payment_timing: 'pay_at_delivery',
    pay_after_merchant_confirm: false,
    current_status: 'out_for_delivery',
    payment_status: 'pending',
    client_cash_to_collect: 5950,
    currency: 'XAF',
  };

  it('uses cash confirmation as the primary action and asks for the exact amount', () => {
    expect(
      resolveAgentOrderPrimaryCta({
        status: 'out_for_delivery',
        assignedAgentId: 'ag-1',
        cashAtDelivery: true,
        needsPayAtDeliveryActions: orderNeedsPayAtDeliveryAgentActions(
          order as any
        ),
      })
    ).toBe('confirmCashCollected');
    const fr = cashCollectionCopy(order, 'fr');
    const amount = formatCashAmount(5950, 'XAF', true);
    expect(fr.button).toBe('Confirmer l’encaissement en espèces');
    expect(fr.mobileMoneyButton).toBe('Envoyer une demande Mobile Money');
    expect(fr.question).toBe(
      'Avez-vous reçu exactement ' + amount + ' du client ?'
    );
    expect(cashCollectionCopy(order, 'en').button).toBe(
      'Confirm cash received'
    );
    expect(orderNeedsPayAtDeliveryAgentActions(order as any)).toBe(false);
  });

  it('offers Mobile Money only when the backend says the market supports it', () => {
    expect(canRequestCashDeliveryMobileMoney(order)).toBe(false);
    const active = { ...order, cash_delivery_mobile_money_available: true };
    expect(canRequestCashDeliveryMobileMoney(active)).toBe(true);
    expect(
      canRequestCashDeliveryMobileMoney({
        ...active,
        current_status: 'complete',
      })
    ).toBe(false);
    expect(
      canRequestCashDeliveryMobileMoney({ ...active, payment_status: 'paid' })
    ).toBe(false);
    expect(
      canRequestCashDeliveryMobileMoney({
        ...active,
        payment_method: 'mobile_money',
      })
    ).toBe(false);
  });
});

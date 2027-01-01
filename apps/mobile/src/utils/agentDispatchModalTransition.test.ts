import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import { resolveAgentOrderPrimaryAction } from './agentOrderPrimaryAction';
import { canRequestCashDeliveryMobileMoney, cashCollectionCopy } from './cashAtDelivery';

const read = (path: string) => readFileSync(join(__dirname, '..', path), 'utf8');

describe('agent dispatch modal sequencing', () => {
  it.each(['screens/agent/HomeScreen.tsx', 'screens/agent/OrdersScreen.tsx'])(
    '%s waits for the confirmation modal to close',
    (file) => {
      const src = read(file);
      const start = src.indexOf('const handleLifecycleConfirm');
      expect(start).toBeGreaterThan(-1);
      const body = src.slice(start, src.indexOf(']);', start));
      expect(body).toContain('runLifecycleTransition(orderId, () => setLifecycle(null)');
      expect(body.indexOf('runLifecycleTransition')).toBeLessThan(body.indexOf('setLoadingOverlayKind'));
      expect(src).toContain('onClosed={onLifecycleConfirmClosed}');
      expect(src).toMatch(/dismissingConfirmOrderId == null &&/);
    }
  );

  it('sequences the agent detail actions and cash completion', () => {
    const src = read('screens/shared/orderDetail/OrderDetailAgentView.tsx');
    expect(src).toContain('runLifecycleTransition(orderId, () => setLifecycleActionConfirm(null)');
    expect(src).toContain('onClosed={cashConfirmDismiss.onDismiss}');
    expect(src).toContain('visible={(actionLoading && !cashCollectingOnIos) || claimLoading}');
    const cash = src.slice(src.indexOf('const confirmCashCollection'), src.indexOf('const handleMarkDelivered'));
    expect(cash.indexOf('await dismissed')).toBeGreaterThan(-1);
    expect(cash.indexOf('await dismissed')).toBeLessThan(cash.indexOf('setDeliverySuccessOrder'));
  });

  it('opens order details for cash collection, where exact amount and Mobile Money are available', () => {
    const order = {
      payment_method: 'cash_at_delivery',
      current_status: 'out_for_delivery',
      payment_status: 'pending',
      currency: 'XAF',
      client_cash_to_collect: 5950,
      cash_delivery_mobile_money_available: true,
    };
    expect(resolveAgentOrderPrimaryAction(order, { markInTransit: false })).toBe('openDetail');
    expect(cashCollectionCopy(order, 'fr').question).toMatch(/^Avez-vous reçu exactement 5.950.FCFA du client \?$/);
    expect(canRequestCashDeliveryMobileMoney(order)).toBe(true);
    expect(canRequestCashDeliveryMobileMoney({ ...order, cash_delivery_mobile_money_available: false })).toBe(false);
  });
});

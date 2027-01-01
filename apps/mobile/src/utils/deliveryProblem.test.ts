import { describe, expect, it } from 'vitest';
import {
  canReportDeliveryProblem,
  deliveryProblemReasons,
  isDeliveryProblemValid,
} from './deliveryProblem';
import en from '../i18n/locales/en.json';
import fr from '../i18n/locales/fr.json';

describe('delivery problem reporting', () => {
  const order = {
    id: '1',
    order_number: '1',
    current_status: 'out_for_delivery',
    assigned_agent_id: 'agent',
    payment_method: 'mobile_money',
    payment_status: 'paid',
  };

  it('is available for prepaid and pay-on-delivery orders only while out for delivery', () => {
    expect(canReportDeliveryProblem(order)).toBe(true);
    expect(
      canReportDeliveryProblem({ ...order, payment_method: 'cash_at_delivery', payment_status: 'pending' })
    ).toBe(true);
    expect(canReportDeliveryProblem({ ...order, payment_method: 'cash_at_delivery' })).toBe(false);
    for (const status of ['picked_up', 'in_transit', 'assigned_to_agent', 'awaiting_client_confirmation', 'complete', 'failed', 'cancelled']) {
      expect(canReportDeliveryProblem({ ...order, current_status: status })).toBe(false);
    }
    expect(canReportDeliveryProblem({ ...order, assigned_agent_id: null })).toBe(false);
  });

  it('keeps existing additional reasons, puts Other last and requires its note', () => {
    const reasons = ['other', 'accident', 'client_refused_to_pay', 'client_unreachable'].map((key) => ({
      id: key,
      reason_key: key,
      is_active: true,
    }));
    expect(deliveryProblemReasons(reasons, order).map((r) => r.id)).toEqual([
      'client_unreachable',
      'accident',
      'other',
    ]);
    expect(isDeliveryProblemValid(reasons[0], ' ')).toBe(false);
    expect(isDeliveryProblemValid(reasons[0], 'Gate locked')).toBe(true);
  });

  it('provides the same translations in English and French', () => {
    expect(Object.keys(fr.agentDeliveryProblem).sort()).toEqual(Object.keys(en.agentDeliveryProblem).sort());
    expect(fr.agentDeliveryProblem.action).toBe('Signaler un problème');
    expect(fr.agentDeliveryProblem.question).toBe('Que s’est-il passé\u00a0?');
  });
});

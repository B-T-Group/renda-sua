import { buildAgentOrderKeyFacts, formatDeadlineWhen } from './agentOrderKeyFacts';
import type { OrderLike } from './types';
import en from '../../../../public/locales/en.json';
import fr from '../../../../public/locales/fr.json';

const t = (key: string, defaultValue: string, options?: Record<string, unknown>) => {
  let out = defaultValue ?? key;
  for (const [name, value] of Object.entries(options ?? {})) {
    out = out.replace(new RegExp(`{{${name}}}`, 'g'), String(value));
  }
  return out;
};

// Local-time dates so the test passes in any CI timezone.
const now = new Date(2026, 7, 2, 12, 0, 0);
const at = (h: number, m = 0, dayDelta = 0) => new Date(2026, 7, 2 + dayDelta, h, m, 0).toISOString();

function order(overrides: Partial<OrderLike> = {}): OrderLike {
  return { id: 'o1', order_number: 'ORD-123', current_status: 'assigned_to_agent', ...overrides };
}

describe('buildAgentOrderKeyFacts', () => {
  it('before pickup shows both deadlines with relative hints', () => {
    const facts = buildAgentOrderKeyFacts(
      order({ pickup_due_at: at(12, 45), estimated_delivery_time: at(14, 0) }),
      now,
      'en',
      t
    );
    expect(facts.orderNumber).toBe('ORD-123');
    expect(facts.rows.map((r) => r.id)).toEqual(['pickup', 'deliver']);
    expect(facts.rows[0]).toMatchObject({ label: 'Pick up by', hint: 'in 45 min', tone: 'neutral' });
    expect(facts.rows[1]).toMatchObject({ label: 'Deliver by', hint: 'in 2 h', tone: 'neutral' });
  });

  it('marks a pickup within 30 minutes as soon and a past one as late', () => {
    const soon = buildAgentOrderKeyFacts(order({ pickup_by: at(12, 20) }), now, 'en', t);
    expect(soon.rows[0]).toMatchObject({ tone: 'soon', hint: 'in 20 min' });
    const late = buildAgentOrderKeyFacts(order({ pickup_due_at: at(10, 50) }), now, 'en', t);
    expect(late.rows[0]).toMatchObject({ tone: 'late', hint: 'Late by 1 h 10 min' });
  });

  it('after pickup turns pickup into a done line and keeps deliver-by live', () => {
    const facts = buildAgentOrderKeyFacts(
      order({ current_status: 'in_transit', pickup_due_at: at(10), estimated_delivery_time: at(11, 30) }),
      now,
      'en',
      t
    );
    expect(facts.rows[0]).toMatchObject({ id: 'pickup', label: 'Picked up', value: null, tone: 'done' });
    expect(facts.rows[1]).toMatchObject({ id: 'deliver', tone: 'late', hint: 'Late by 30 min' });
  });

  it('shows the selected slot under deliver-by for scheduled orders', () => {
    const facts = buildAgentOrderKeyFacts(
      order({
        fulfillment_timing: 'scheduled',
        delivery_time_windows: [
          { id: 'w1', preferred_date: '2026-08-03', time_slot_start: '09:00:00', time_slot_end: '11:00:00', is_confirmed: true },
        ],
      }),
      now,
      'en',
      t
    );
    const deliver = facts.rows.find((r) => r.id === 'deliver');
    expect(deliver?.detail).toBe('Slot 9:00 AM – 11:00 AM');
    expect(deliver?.value).toMatch(/^Tomorrow, /);
    expect(deliver?.hint).toBe('in 23 h');
  });

  it('asap orders without a deadline say as soon as possible', () => {
    const facts = buildAgentOrderKeyFacts(order({ fulfillment_timing: 'asap' }), now, 'en', t);
    expect(facts.rows).toEqual([
      expect.objectContaining({ id: 'deliver', value: 'As soon as possible', hint: null }),
    ]);
  });

  it('delivered orders show both rows as done, with the delivery time', () => {
    const facts = buildAgentOrderKeyFacts(
      order({ current_status: 'complete', actual_delivery_time: at(11, 5) }),
      now,
      'en',
      t
    );
    expect(facts.rows.map((r) => [r.id, r.tone])).toEqual([
      ['pickup', 'done'],
      ['deliver', 'done'],
    ]);
    expect(facts.rows[1].value).toBeTruthy();
  });

  it('cancelled orders only keep the order number', () => {
    const facts = buildAgentOrderKeyFacts(
      order({ current_status: 'cancelled', pickup_due_at: at(13) }),
      now,
      'en',
      t
    );
    expect(facts.rows).toEqual([]);
    expect(facts.orderNumber).toBe('ORD-123');
  });
});

describe('formatDeadlineWhen', () => {
  it('shows only the time today and a day label otherwise', () => {
    expect(formatDeadlineWhen(at(15, 30), now, 'en', t)).not.toMatch(/,/);
    expect(formatDeadlineWhen(at(9, 0, -1), now, 'en', t)).toMatch(/^Yesterday, /);
    expect(formatDeadlineWhen(at(9, 0, 3), now, 'fr', t)).toMatch(/5 août, 0?9:00$/);
  });
});

describe('orders.delivery.keyFacts copy', () => {
  it('has EN and FR strings for every key', () => {
    expect(Object.keys(fr.orders.delivery.keyFacts).sort()).toEqual(Object.keys(en.orders.delivery.keyFacts).sort());
    expect(en.orders.delivery.keyFacts.pickupBy).toBe('Pick up by');
    expect(fr.orders.delivery.keyFacts.deliverBy).toBe('À livrer avant');
    for (const value of Object.values(fr.orders.delivery.keyFacts)) {
      expect(value).not.toMatch(/'/);
      expect(value).not.toMatch(/ [:?!]/);
    }
  });
});

describe('delivery VM urgency uses the pickup deadline, not the delivery estimate', () => {
  it('assigned orders count down to pickup_due_at', async () => {
    const { buildDeliveryOrderViewModel } = await import('./buildDeliveryOrderViewModel');
    const vm = buildDeliveryOrderViewModel(
      order({ pickup_due_at: at(12, 30), estimated_delivery_time: at(14) }),
      { t, now, locale: 'en' }
    );
    expect(vm.urgency?.deadlineAt).toBe(at(12, 30));
  });
});

describe('orders.delivery.keyFacts keys used in code', () => {
  it('all exist in EN and FR', () => {
    const { readFileSync } = require('fs');
    const { join } = require('path');
    const files = ['agentOrderKeyFacts.ts', '../delivery/AgentOrderKeyFacts.tsx'];
    const used = files.flatMap((f) =>
      [...readFileSync(join(__dirname, f), 'utf8').matchAll(/'orders\.delivery\.keyFacts\.(\w+)'/g)].map(
        (m: RegExpMatchArray) => m[1]
      )
    );
    expect(used.length).toBeGreaterThan(10);
    for (const key of used) {
      expect(en.orders.delivery.keyFacts).toHaveProperty(key);
      expect(fr.orders.delivery.keyFacts).toHaveProperty(key);
    }
  });
});

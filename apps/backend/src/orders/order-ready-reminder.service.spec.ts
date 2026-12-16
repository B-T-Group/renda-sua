import { FulfillmentPromiseService } from './fulfillment-promise.service';
import { OrderReadyReminderCronService } from './order-ready-reminder-cron.service';
import { OrderReadyReminderService } from './order-ready-reminder.service';

type Vars = Record<string, any>;

interface OrderState {
  id: string;
  order_number: string;
  current_status: string;
  fulfillment_timing: string | null;
  fulfillment_method: string | null;
  payment_status: string | null;
  pay_after_merchant_confirm: boolean | null;
  business_location_id: string;
  country: string;
  items: string[];
  owner: string;
  lang: string | null;
}

interface WindowState {
  orderId: string;
  preferred_date: string;
  time_slot_start: string;
  time_slot_end: string;
  is_confirmed: boolean;
  created_at: string;
}

const TIMES: Record<string, string> = {
  GA: 'Africa/Libreville', // UTC+1
  CM: 'Africa/Douala', // UTC+1
  CA: 'America/Toronto', // UTC-5 in December
};

const at = (iso: string) => new Date(`2026-12-10T${iso}Z`);

/** In-memory Hasura: applies the server-side filters the sweeper's queries ask for. */
function world(opts: { serverFilter?: boolean } = {}) {
  const serverFilter = opts.serverFilter ?? true;
  const state = {
    orders: new Map<string, OrderState>(),
    windows: [] as WindowState[],
    reminders: new Map<string, { order_id: string; kind: number; pickup_at: string; skipped: boolean }>(),
    queries: [] as string[],
    candidateVars: null as Vars | null,
    onCandidates: null as null | (() => void),
    claimThrows: false,
  };
  const op = (q: string) => /(?:query|mutation) (\w+)/.exec(q)?.[1] ?? '?';
  const orderOf = (id: string) => state.orders.get(id)!;
  const executeQuery = jest.fn(async (query: string, vars: Vars) => {
    state.queries.push(op(query));
    if (op(query) === 'OrderReadyReminderCandidates') {
      state.candidateVars = vars;
      state.onCandidates?.();
      const rows = state.windows
        .filter((w) => {
          const o = orderOf(w.orderId);
          if (!serverFilter) return true;
          return (
            w.is_confirmed &&
            w.preferred_date >= vars.from &&
            w.preferred_date <= vars.to &&
            ['confirmed', 'preparing'].includes(o.current_status) &&
            o.fulfillment_timing === 'scheduled' &&
            ['pickup', 'delivery'].includes(o.fulfillment_method ?? '')
          );
        })
        .map((w) => {
          const o = orderOf(w.orderId);
          return {
            preferred_date: w.preferred_date,
            time_slot_start: w.time_slot_start,
            time_slot_end: w.time_slot_end,
            created_at: w.created_at,
            order: {
              id: o.id,
              current_status: o.current_status,
              fulfillment_timing: o.fulfillment_timing,
              fulfillment_method: o.fulfillment_method,
              payment_status: o.payment_status,
              pay_after_merchant_confirm: o.pay_after_merchant_confirm,
              business_location: { address: { country: o.country } },
              delivery_address: null,
            },
          };
        });
      return { delivery_time_windows: rows };
    }
    if (op(query) === 'OrderReadyReminderDetail') {
      return {
        orders: (vars.ids as string[]).map((id) => {
          const o = orderOf(id);
          return {
            id: o.id,
            order_number: o.order_number,
            current_status: o.current_status,
            fulfillment_timing: o.fulfillment_timing,
            fulfillment_method: o.fulfillment_method,
            payment_status: o.payment_status,
            pay_after_merchant_confirm: o.pay_after_merchant_confirm,
            business_location_id: o.business_location_id,
            business: { user_id: o.owner, user: { preferred_language: o.lang } },
            order_items: o.items.slice(0, 1).map((item_name) => ({ item_name })),
            order_items_aggregate: { aggregate: { count: o.items.length } },
          };
        }),
      };
    }
    throw new Error(`unexpected query ${op(query)}`);
  });
  const key = (o: { order_id: string; kind: number; pickup_at: string }) =>
    `${o.order_id}|${o.kind}|${o.pickup_at}`;
  const executeMutation = jest.fn(async (mutation: string, vars: Vars) => {
    if (op(mutation) === 'ClaimOrderReadyReminder') {
      if (state.claimThrows) throw new Error('hasura down');
      const row = vars.object;
      if (state.reminders.has(key(row))) return { insert_order_ready_reminders_one: null };
      state.reminders.set(key(row), row);
      return { insert_order_ready_reminders_one: { order_id: row.order_id } };
    }
    if (op(mutation) === 'UnclaimOrderReadyReminder') {
      state.reminders.delete(key({ order_id: vars.orderId, kind: vars.kind, pickup_at: vars.pickupAt }));
      return { delete_order_ready_reminders_by_pk: { order_id: vars.orderId } };
    }
    throw new Error(`unexpected mutation ${op(mutation)}`);
  });
  return { state, executeQuery, executeMutation };
}

function build(w: ReturnType<typeof world>) {
  const notifications = { sendOrderReadyReminderNotifications: jest.fn().mockResolvedValue(undefined) };
  const promise = new FulfillmentPromiseService(
    {} as any,
    { get: jest.fn() } as any,
    { getTimezone: jest.fn(async (c: string) => TIMES[c] ?? 'UTC') } as any
  );
  const service = new OrderReadyReminderService(
    { executeQuery: w.executeQuery, executeMutation: w.executeMutation } as any,
    notifications as any,
    promise
  );
  return { service, notifications };
}

let seq = 0;
/** A scheduled order with a confirmed slot (default 14:00 in Libreville = 13:00Z on 2026-12-10). */
function addOrder(
  w: ReturnType<typeof world>,
  over: Partial<OrderState> = {},
  win: Partial<WindowState> = {}
): OrderState {
  seq += 1;
  const order: OrderState = {
    id: `ord-${seq}`,
    order_number: `ORD-${1000 + seq}`,
    current_status: 'confirmed',
    fulfillment_timing: 'scheduled',
    fulfillment_method: 'pickup',
    payment_status: 'paid',
    pay_after_merchant_confirm: false,
    business_location_id: 'loc-1',
    country: 'GA',
    items: ['Jollof Rice'],
    owner: 'owner-1',
    lang: 'en',
    ...over,
  };
  w.state.orders.set(order.id, order);
  w.state.windows.push({
    orderId: order.id,
    preferred_date: '2026-12-10',
    time_slot_start: '14:00:00',
    time_slot_end: '16:00:00',
    is_confirmed: true,
    created_at: '2026-12-09T10:00:00Z',
    ...win,
  });
  return order;
}

describe('OrderReadyReminderService.runSweep', () => {
  it('sends nothing more than 30 minutes before pickup and does not even load details', async () => {
    const w = world();
    addOrder(w);
    const { service, notifications } = build(w);
    const res = await service.runSweep(at('12:29:59'));
    expect(res).toEqual({ candidates: 1, due: 0, sent: 0 });
    expect(notifications.sendOrderReadyReminderNotifications).not.toHaveBeenCalled();
    expect(w.state.queries).toEqual(['OrderReadyReminderCandidates']);
    expect(w.state.reminders.size).toBe(0);
  });

  it('sends the T-30 reminder with the order, item and pickup instant', async () => {
    const w = world();
    const order = addOrder(w, { items: ['Jollof Rice', 'Plantain', 'Soda'], lang: 'fr' });
    const { service, notifications } = build(w);
    const res = await service.runSweep(at('12:30:00'));
    expect(res.sent).toBe(1);
    expect(notifications.sendOrderReadyReminderNotifications).toHaveBeenCalledWith({
      orderId: order.id,
      orderNumber: order.order_number,
      itemName: 'Jollof Rice',
      itemCount: 3,
      pickupAt: '2026-12-10T13:00:00.000Z',
      reminderKind: 30,
      businessUserId: 'owner-1',
      businessLocationId: 'loc-1',
      preferredLanguage: 'fr',
    });
  });

  it('sends the T-15 reminder after the T-30 one', async () => {
    const w = world();
    addOrder(w);
    const { service, notifications } = build(w);
    await service.runSweep(at('12:30:20'));
    await service.runSweep(at('12:44:59'));
    expect(notifications.sendOrderReadyReminderNotifications).toHaveBeenCalledTimes(1);
    await service.runSweep(at('12:45:00'));
    const kinds = notifications.sendOrderReadyReminderNotifications.mock.calls.map((c) => c[0].reminderKind);
    expect(kinds).toEqual([30, 15]);
  });

  it('sends exactly two reminders over a minute-by-minute run through pickup', async () => {
    const w = world();
    addOrder(w);
    const { service, notifications } = build(w);
    for (let minute = 0; minute <= 70; minute += 1) {
      await service.runSweep(new Date(at('12:00:00').getTime() + minute * 60_000));
    }
    const kinds = notifications.sendOrderReadyReminderNotifications.mock.calls.map((c) => c[0].reminderKind);
    expect(kinds).toEqual([30, 15]);
  });

  it('sends one reminder now for an order confirmed 20 minutes before pickup, then the T-15', async () => {
    const w = world();
    addOrder(w);
    const { service, notifications } = build(w);
    await service.runSweep(at('12:40:00'));
    await service.runSweep(at('12:41:00'));
    await service.runSweep(at('12:45:00'));
    const kinds = notifications.sendOrderReadyReminderNotifications.mock.calls.map((c) => c[0].reminderKind);
    expect(kinds).toEqual([30, 15]);
  });

  it('sends only the T-15 (and claims the missed 30 as skipped) when confirmed under 15 minutes out', async () => {
    const w = world();
    const order = addOrder(w);
    const { service, notifications } = build(w);
    await service.runSweep(at('12:50:00'));
    await service.runSweep(at('12:51:00'));
    await service.runSweep(at('12:59:00'));
    const kinds = notifications.sendOrderReadyReminderNotifications.mock.calls.map((c) => c[0].reminderKind);
    expect(kinds).toEqual([15]);
    const rows = [...w.state.reminders.values()];
    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ order_id: order.id, kind: 30, skipped: true }),
        expect.objectContaining({ order_id: order.id, kind: 15, skipped: false }),
      ])
    );
  });

  it('sends nothing at or after the pickup time', async () => {
    const w = world();
    addOrder(w);
    const { service, notifications } = build(w);
    await service.runSweep(at('13:00:00'));
    await service.runSweep(at('13:20:00'));
    expect(notifications.sendOrderReadyReminderNotifications).not.toHaveBeenCalled();
  });

  it('re-arms both reminders when the slot moves later', async () => {
    const w = world();
    addOrder(w);
    const { service, notifications } = build(w);
    await service.runSweep(at('12:30:00')); // T-30 for 13:00Z
    // The slot moves from 14:00 to 14:30 Libreville (13:30Z).
    w.state.windows[0].time_slot_start = '14:30:00';
    await service.runSweep(at('12:50:00')); // still 40 min out: nothing
    expect(notifications.sendOrderReadyReminderNotifications).toHaveBeenCalledTimes(1);
    await service.runSweep(at('13:00:00')); // T-30 for the new slot
    await service.runSweep(at('13:15:00')); // T-15 for the new slot
    const calls = notifications.sendOrderReadyReminderNotifications.mock.calls.map((c) => [
      c[0].reminderKind,
      c[0].pickupAt,
    ]);
    expect(calls).toEqual([
      [30, '2026-12-10T13:00:00.000Z'],
      [30, '2026-12-10T13:30:00.000Z'],
      [15, '2026-12-10T13:30:00.000Z'],
    ]);
  });

  it('does not remind for a slot moved out of the window before its time', async () => {
    const w = world();
    addOrder(w);
    const { service, notifications } = build(w);
    w.state.windows[0].time_slot_start = '18:00:00';
    await service.runSweep(at('12:40:00'));
    expect(notifications.sendOrderReadyReminderNotifications).not.toHaveBeenCalled();
  });

  it('uses the latest window when an order has more than one row', async () => {
    const w = world();
    const order = addOrder(w);
    w.state.windows.push({
      orderId: order.id,
      preferred_date: '2026-12-10',
      time_slot_start: '16:00:00',
      time_slot_end: '18:00:00',
      is_confirmed: true,
      created_at: '2026-12-09T12:00:00Z',
    });
    const { service, notifications } = build(w);
    await service.runSweep(at('12:35:00')); // 25 min before the old slot, 2h25 before the new
    expect(notifications.sendOrderReadyReminderNotifications).not.toHaveBeenCalled();
  });

  it.each(['cancelled', 'ready_for_pickup', 'assigned_to_agent', 'picked_up', 'pending', 'complete'])(
    'does not remind for an order in %s',
    async (status) => {
      const w = world();
      addOrder(w, { current_status: status });
      const { service, notifications } = build(w);
      await service.runSweep(at('12:40:00'));
      expect(notifications.sendOrderReadyReminderNotifications).not.toHaveBeenCalled();
      expect(w.state.reminders.size).toBe(0);
    }
  );

  it('reminds orders that are preparing as well as confirmed', async () => {
    const w = world();
    addOrder(w, { current_status: 'preparing' });
    addOrder(w, { current_status: 'confirmed' });
    const { service, notifications } = build(w);
    await service.runSweep(at('12:40:00'));
    expect(notifications.sendOrderReadyReminderNotifications).toHaveBeenCalledTimes(2);
  });

  it('does not remind when the order was marked ready between the two reads', async () => {
    const w = world();
    const order = addOrder(w);
    const { service, notifications } = build(w);
    w.state.onCandidates = () => {
      // The candidate read saw it confirmed; the business marks it ready right after.
      queueMicrotask(() => {
        order.current_status = 'ready_for_pickup';
      });
    };
    await service.runSweep(at('12:40:00'));
    expect(notifications.sendOrderReadyReminderNotifications).not.toHaveBeenCalled();
    expect(w.state.reminders.size).toBe(0);
  });

  it('does not remind for an unconfirmed slot, ASAP, shipping or rental orders', async () => {
    const w = world();
    addOrder(w, {}, { is_confirmed: false });
    addOrder(w, { fulfillment_timing: 'asap' });
    addOrder(w, { fulfillment_method: 'shipping' });
    addOrder(w, { fulfillment_method: 'rental' });
    const { service, notifications } = build(w);
    await service.runSweep(at('12:40:00'));
    expect(notifications.sendOrderReadyReminderNotifications).not.toHaveBeenCalled();
  });

  it('keeps shipping and rental out even if the server filter lets them through', async () => {
    const w = world({ serverFilter: false });
    addOrder(w, { fulfillment_method: 'shipping' });
    addOrder(w, { fulfillment_method: 'rental' });
    addOrder(w, { fulfillment_timing: 'asap' });
    addOrder(w, { current_status: 'cancelled' });
    const { service, notifications } = build(w);
    const res = await service.runSweep(at('12:40:00'));
    expect(res.due).toBe(0);
    expect(notifications.sendOrderReadyReminderNotifications).not.toHaveBeenCalled();
    expect(w.state.reminders.size).toBe(0);
  });

  it('reminds delivery orders on the slot start too', async () => {
    const w = world();
    addOrder(w, { fulfillment_method: 'delivery' });
    const { service, notifications } = build(w);
    await service.runSweep(at('12:30:00'));
    expect(notifications.sendOrderReadyReminderNotifications).toHaveBeenCalledWith(
      expect.objectContaining({ pickupAt: '2026-12-10T13:00:00.000Z', reminderKind: 30 })
    );
  });

  describe('idempotency', () => {
    it('sends once when the same sweep runs twice', async () => {
      const w = world();
      addOrder(w);
      const { service, notifications } = build(w);
      await service.runSweep(at('12:30:00'));
      await service.runSweep(at('12:30:00'));
      await service.runSweep(at('12:31:30'));
      expect(notifications.sendOrderReadyReminderNotifications).toHaveBeenCalledTimes(1);
    });

    it('sends once when two instances sweep at the same moment', async () => {
      const w = world();
      addOrder(w);
      addOrder(w);
      const { service, notifications } = build(w);
      const second = build(w);
      await Promise.all([
        service.runSweep(at('12:30:00')),
        second.service.runSweep(at('12:30:00')),
      ]);
      const sent =
        notifications.sendOrderReadyReminderNotifications.mock.calls.length +
        second.notifications.sendOrderReadyReminderNotifications.mock.calls.length;
      expect(sent).toBe(2); // one per order, not one per instance
    });

    it('does not send when the claim cannot be written', async () => {
      const w = world();
      addOrder(w);
      w.state.claimThrows = true;
      const { service, notifications } = build(w);
      await service.runSweep(at('12:30:00'));
      expect(notifications.sendOrderReadyReminderNotifications).not.toHaveBeenCalled();
    });

    it('gives the claim back when sending throws so the next sweep retries', async () => {
      const w = world();
      addOrder(w);
      const { service, notifications } = build(w);
      notifications.sendOrderReadyReminderNotifications.mockRejectedValueOnce(new Error('push down'));
      const first = await service.runSweep(at('12:30:00'));
      expect(first.sent).toBe(0);
      expect(w.state.reminders.size).toBe(0);
      const second = await service.runSweep(at('12:31:00'));
      expect(second.sent).toBe(1);
      expect(notifications.sendOrderReadyReminderNotifications).toHaveBeenCalledTimes(2);
    });
  });

  describe('pay-after orders', () => {
    it('waits until the client has paid, then sends what is still due', async () => {
      const w = world();
      const order = addOrder(w, { pay_after_merchant_confirm: true, payment_status: 'pending' });
      const { service, notifications } = build(w);
      await service.runSweep(at('12:30:00'));
      await service.runSweep(at('12:35:00'));
      expect(notifications.sendOrderReadyReminderNotifications).not.toHaveBeenCalled();
      expect(w.state.reminders.size).toBe(0);
      order.payment_status = 'paid';
      await service.runSweep(at('12:40:00'));
      expect(notifications.sendOrderReadyReminderNotifications).toHaveBeenCalledWith(
        expect.objectContaining({ orderId: order.id, reminderKind: 30 })
      );
    });

    it('sends only the T-15 when payment lands after T-15', async () => {
      const w = world();
      const order = addOrder(w, { pay_after_merchant_confirm: true, payment_status: 'pending' });
      const { service, notifications } = build(w);
      await service.runSweep(at('12:50:00'));
      order.payment_status = 'authorized';
      await service.runSweep(at('12:52:00'));
      const kinds = notifications.sendOrderReadyReminderNotifications.mock.calls.map((c) => c[0].reminderKind);
      expect(kinds).toEqual([15]);
    });
  });

  describe('time zones', () => {
    it('anchors each order to its business location zone', async () => {
      const w = world();
      const cm = addOrder(w, { country: 'CM' }); // 14:00 Douala = 13:00Z
      const ca = addOrder(w, { country: 'CA' }); // 14:00 Toronto = 19:00Z
      const { service, notifications } = build(w);
      await service.runSweep(at('12:30:00'));
      expect(notifications.sendOrderReadyReminderNotifications.mock.calls.map((c) => c[0].orderId)).toEqual([
        cm.id,
      ]);
      await service.runSweep(at('18:30:00'));
      expect(notifications.sendOrderReadyReminderNotifications.mock.calls.map((c) => c[0].orderId)).toEqual([
        cm.id,
        ca.id,
      ]);
      expect(notifications.sendOrderReadyReminderNotifications.mock.calls[1][0].pickupAt).toBe(
        '2026-12-10T19:00:00.000Z'
      );
    });

    it('reads windows dated within a day either side of the UTC date', async () => {
      const w = world();
      addOrder(w);
      const { service } = build(w);
      await service.runSweep(at('12:30:00'));
      expect(w.state.candidateVars).toMatchObject({ from: '2026-12-09', to: '2026-12-11' });
    });
  });
});

describe('OrderReadyReminderCronService', () => {
  it('runs the sweep and swallows failures', async () => {
    const runSweep = jest
      .fn()
      .mockResolvedValueOnce({ candidates: 0, due: 0, sent: 0 })
      .mockRejectedValueOnce(new Error('boom'));
    const cron = new OrderReadyReminderCronService({ runSweep } as any);
    await expect(cron.handle()).resolves.toBeUndefined();
    await expect(cron.handle()).resolves.toBeUndefined();
    expect(runSweep).toHaveBeenCalledTimes(2);
  });

  it('does not start a sweep while the previous one is still running', async () => {
    const releases: Array<() => void> = [];
    const runSweep = jest.fn(
      () =>
        new Promise((resolve) => {
          releases.push(() => resolve({ candidates: 0, due: 0, sent: 0 }));
        })
    );
    const cron = new OrderReadyReminderCronService({ runSweep } as any);
    const first = cron.handle();
    await cron.handle();
    expect(runSweep).toHaveBeenCalledTimes(1);
    releases[0]();
    await first;
    const third = cron.handle();
    expect(runSweep).toHaveBeenCalledTimes(2);
    releases[1]();
    await third;
  });
});

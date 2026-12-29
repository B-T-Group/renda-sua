import { readFileSync } from 'fs';
import { join } from 'path';
import { Logger } from '@nestjs/common';
import { recordMerchantActivity } from './merchant-activity';
import { SET_MERCHANT_PRESENCE_VISIBILITY } from './merchant-presence.queries';
import { MerchantPresenceService, PRESENCE_READ_TIMEOUT_MS } from './merchant-presence.service';
import type { MerchantPresenceRow } from './merchant-presence.util';

const BIZ = '11111111-1111-4111-8111-111111111111';
const LOC = '22222222-2222-4222-8222-222222222222';
const LOC2 = '33333333-3333-4333-8333-333333333333';
const M = 60_000;
const D = 24 * 60 * M;
const target = { businessId: BIZ, locationId: LOC, timezone: 'Africa/Douala' };
const flush = () => new Promise((r) => setImmediate(r));

/** In-memory stand-in for the table, its upsert condition and triggers. */
function fakeDb(configDays: number | null = 3) {
  const rows = new Map<string, MerchantPresenceRow>();
  const hasura = {
    executeQuery: jest.fn(async (_q: string, v: any) => {
      if (v.scopeIds) {
        return {
          merchant_presence: v.scopeIds.map((id: string) => rows.get(id)).filter(Boolean),
          ...(v.withConfig && {
            application_configurations: configDays === null ? [] : [{ number_value: configDays }],
          }),
        };
      }
      return { merchant_presence_by_pk: rows.get(v.businessId) ?? null };
    }),
    executeMutation: jest.fn(async (q: string, v: any) => {
      if (q === SET_MERCHANT_PRESENCE_VISIBILITY) {
        const prev = rows.get(v.businessId);
        rows.set(v.businessId, {
          business_id: v.businessId,
          business_location_id: null,
          last_active_at: v.hidden ? null : prev?.last_active_at ?? null,
          hidden: v.hidden,
        });
        if (v.hidden) {
          for (const [k, r] of rows) if (r.business_location_id) rows.delete(k);
        }
        return { insert_merchant_presence_one: { hidden: v.hidden } };
      }
      const prev = rows.get(v.scopeId);
      if (rows.get(v.businessId)?.hidden) return { insert_merchant_presence_one: null };
      if (prev?.last_active_at && Date.parse(prev.last_active_at) >= Date.parse(v.cutoff)) {
        return { insert_merchant_presence_one: null };
      }
      rows.set(v.scopeId, {
        business_id: v.businessId,
        business_location_id: v.locationId,
        last_active_at: new Date().toISOString(),
        hidden: false,
      });
      return { insert_merchant_presence_one: { scope_id: v.scopeId } };
    }),
  };
  return { rows, hasura };
}

describe('MerchantPresenceService', () => {
  let now: number;
  let db: ReturnType<typeof fakeDb>;
  let service: MerchantPresenceService;
  const make = () => new MerchantPresenceService(db.hasura as any);
  const act = async (s = service, locationId?: string) => {
    s.record({ businessId: BIZ, locationId });
    await flush();
  };

  beforeEach(() => {
    now = Date.parse('2026-12-29T15:00:00Z');
    jest.useFakeTimers({ now, doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'] });
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    db = fakeDb();
    service = make();
  });
  afterEach(() => {
    service.onModuleDestroy();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });
  const advance = (ms: number) => {
    now += ms;
    jest.setSystemTime(now);
  };

  it('throttles writes to one per scope per minute', async () => {
    await act();
    advance(59_000);
    await act();
    expect(db.hasura.executeMutation).toHaveBeenCalledTimes(1);
    await act(service, LOC);
    expect(db.hasura.executeMutation).toHaveBeenCalledTimes(2);
    advance(2_000);
    await act();
    expect(db.hasura.executeMutation).toHaveBeenCalledTimes(3);
  });

  it('lets the latest of several sessions and instances win', async () => {
    const other = make();
    await act();
    const first = db.rows.get(BIZ)?.last_active_at;
    advance(20_000);
    await act(other);
    expect(db.rows.get(BIZ)?.last_active_at).toBe(first);
    advance(10 * M);
    expect((await service.forStore(target)).presence?.state).toBe('recent');
    await act(other);
    expect((await service.forStore(target)).presence?.state).toBe('online');
    expect(db.rows.size).toBe(1);
  });

  it('scopes staff activity to one location', async () => {
    await act(service, LOC);
    expect((await service.forStore(target)).presence?.state).toBe('online');
    expect((await service.forStore({ ...target, locationId: LOC2 })).presence).toBeNull();
  });

  it('receives activity through the hook only while running', async () => {
    recordMerchantActivity({ businessId: BIZ });
    service.onModuleInit();
    recordMerchantActivity({ businessId: BIZ });
    await flush();
    expect(db.hasura.executeMutation).toHaveBeenCalledTimes(1);
  });

  it('ignores invalid ids', async () => {
    service.record({ businessId: 'nope' });
    await flush();
    expect(db.hasura.executeMutation).not.toHaveBeenCalled();
  });

  it('swallows write failures', async () => {
    db.hasura.executeMutation.mockRejectedValueOnce(new Error('down'));
    expect(() => service.record({ businessId: BIZ })).not.toThrow();
    await flush();
  });

  it('returns no presence when the read fails or hangs', async () => {
    const none = { presence: null, may_delay_confirmation: false };
    db.hasura.executeQuery.mockRejectedValueOnce(new Error('down'));
    await expect(service.forStore(target)).resolves.toEqual(none);
    db.hasura.executeQuery.mockReturnValueOnce(new Promise(() => undefined));
    const pending = service.forStore(target);
    jest.advanceTimersByTime(PRESENCE_READ_TIMEOUT_MS);
    await expect(pending).resolves.toEqual(none);
  });

  it('reads the delay threshold from application_configurations', async () => {
    db = fakeDb(1);
    service = make();
    await act();
    advance(2 * D);
    expect((await service.forStore(target)).may_delay_confirmation).toBe(true);
    expect(db.hasura.executeQuery.mock.calls[0][1].configKey).toBe(
      'merchant_presence_delay_note_days'
    );
  });

  it('never exposes the raw timestamp', async () => {
    await act();
    const json = JSON.stringify(await service.forStore(target));
    expect(json).not.toContain('last_active_at');
    expect(json).not.toContain('2026-12-29');
  });

  it('gives item pages only online or recent', async () => {
    await act();
    expect((await service.forItem(target))?.state).toBe('online');
    advance(31 * M);
    expect(await service.forItem(target)).toBeNull();
  });

  it('hides and restores visibility', async () => {
    expect(await service.isVisible(BIZ)).toBe(true);
    await act();
    expect(await service.setVisible(BIZ, false)).toBe(false);
    expect(await service.isVisible(BIZ)).toBe(false);
    await act();
    expect(await service.forStore(target)).toEqual({ presence: null, may_delay_confirmation: false });
    expect(await service.setVisible(BIZ, true)).toBe(true);
    await act();
    expect((await service.forStore(target)).presence?.state).toBe('online');
  });

  it('reports unknown visibility when the read fails', async () => {
    db.hasura.executeQuery.mockRejectedValueOnce(new Error('down'));
    expect(await service.isVisible(BIZ)).toBeNull();
  });

  describe('checkout', () => {
    const response = {
      can_proceed: true,
      blocking_errors: [] as unknown[],
      groups: [
        { business_id: BIZ, business_location_id: LOC, total: 10 },
        { business_id: LOC2, business_location_id: undefined, total: 5 },
      ],
    };

    it('adds only the delay flag, in one lookup, even past 7 days', async () => {
      await act();
      advance(9 * D);
      const out = await service.withCheckoutDelayNotes(response);
      expect(db.hasura.executeQuery).toHaveBeenCalledTimes(1);
      expect(out).toEqual({
        ...response,
        groups: [
          { ...response.groups[0], may_delay_confirmation: true },
          { ...response.groups[1], may_delay_confirmation: false },
        ],
      });
    });

    it('leaves blocked checkouts alone', async () => {
      const blocked = { ...response, can_proceed: false, blocking_errors: [{ code: 'X' }] };
      expect(await service.withCheckoutDelayNotes(blocked)).toBe(blocked);
      expect(db.hasura.executeQuery).not.toHaveBeenCalled();
    });
  });

  it('has no Hasura role permissions and seeds the 3-day default', () => {
    const hasura = join(__dirname, '../../../hasura');
    const tables = join(hasura, 'metadata/databases/Rendasua/tables');
    const meta = readFileSync(join(tables, 'public_merchant_presence.yaml'), 'utf8');
    expect(meta).not.toMatch(/permissions|relationships/);
    expect(readFileSync(join(tables, 'tables.yaml'), 'utf8')).toContain('public_merchant_presence.yaml');
    expect(readFileSync(join(tables, 'public_businesses.yaml'), 'utf8')).not.toContain('merchant_presence');
    const sql = readFileSync(
      join(hasura, 'migrations/Rendasua/20261229180000_merchant_presence/up.sql'),
      'utf8'
    );
    expect(sql).toMatch(/'merchant_presence_delay_note_days'[\s\S]*'number', 3,/);
  });
});

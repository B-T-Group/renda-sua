import { describe, expect, it } from 'vitest';
import { incomingConfirmOpts } from './incomingConfirmOpts';

describe('incomingConfirmOpts', () => {
  it('forwards the table, the no-table answer and the ready time', () => {
    expect(
      incomingConfirmOpts({ orderId: 'o1', ready_in_minutes: 30, table_id: 't-4', table_label: '4' })
    ).toEqual({
      ready_in_minutes: 30,
      eat_in_unavailable: undefined,
      table_label: '4',
      table_id: 't-4',
    });
    expect(incomingConfirmOpts({ orderId: 'o1', eat_in_unavailable: true }).eat_in_unavailable).toBe(true);
  });

  it('does not invent a table', () => {
    const opts = incomingConfirmOpts({ orderId: 'o1', ready_in_minutes: 15 });
    expect(opts.table_id).toBeUndefined();
    expect(opts.table_label).toBeUndefined();
  });
});

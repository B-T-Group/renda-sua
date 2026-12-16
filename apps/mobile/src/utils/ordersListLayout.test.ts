import { describe, expect, it } from 'vitest';
import { ordersListLayoutFor } from './ordersListLayout';

describe('ordersListLayoutFor', () => {
  it('uses slim rows on phone widths', () => {
    expect(ordersListLayoutFor(320)).toBe('compact');
    expect(ordersListLayoutFor(390)).toBe('compact');
    expect(ordersListLayoutFor(430)).toBe('compact');
    expect(ordersListLayoutFor(699)).toBe('compact');
  });

  it('uses the table on iPad portrait widths, mini to 12.9 inch', () => {
    for (const w of [700, 744, 768, 820, 834, 999]) expect(ordersListLayoutFor(w)).toBe('table');
  });

  it('uses the wide table on iPad landscape and large windows', () => {
    for (const w of [1000, 1024, 1180, 1366]) expect(ordersListLayoutFor(w)).toBe('wide');
  });

  it('falls back to compact on a bad width', () => {
    expect(ordersListLayoutFor(Number.NaN)).toBe('compact');
    expect(ordersListLayoutFor(0)).toBe('compact');
  });
});

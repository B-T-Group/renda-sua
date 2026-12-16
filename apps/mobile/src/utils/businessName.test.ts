import { describe, expect, it } from 'vitest';
import { checkBusinessName } from './businessName';

describe('checkBusinessName', () => {
  it('trims the name', () => {
    expect(checkBusinessName('  Acme Store ')).toEqual({ ok: true, name: 'Acme Store' });
  });

  it('accepts exactly 2 and exactly 80 characters', () => {
    expect(checkBusinessName('AB').ok).toBe(true);
    expect(checkBusinessName('x'.repeat(80)).ok).toBe(true);
  });

  it('flags empty, short and long names', () => {
    expect(checkBusinessName('   ')).toEqual({ ok: false, problem: 'name_required' });
    expect(checkBusinessName(' a ')).toEqual({ ok: false, problem: 'name_too_short' });
    expect(checkBusinessName('x'.repeat(81))).toEqual({ ok: false, problem: 'name_too_long' });
  });

  it('counts accented letters and emoji as one character each, like the server', () => {
    expect(checkBusinessName('é'.repeat(80)).ok).toBe(true);
    expect(checkBusinessName('😀'.repeat(80)).ok).toBe(true);
    expect(checkBusinessName('😀'.repeat(81)).ok).toBe(false);
  });
});

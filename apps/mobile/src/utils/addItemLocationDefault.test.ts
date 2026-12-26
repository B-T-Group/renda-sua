import { describe, expect, it } from 'vitest';
import {
  mostRecentLocationId,
  pickDefaultLocationId,
} from './addItemLocationDefault';

const older = { id: 'a', created_at: '2026-01-01T00:00:00Z' };
const newer = { id: 'b', created_at: '2026-06-01T00:00:00Z' };
const newest = { id: 'c', created_at: '2026-12-01T00:00:00Z' };

describe('pickDefaultLocationId', () => {
  it('auto-selects the only location', () => {
    expect(pickDefaultLocationId({ locations: [older] })).toBe('a');
    expect(
      pickDefaultLocationId({ locations: [older], lastUsedLocationId: 'zzz' })
    ).toBe('a');
  });

  it('uses the last-used location when there are several and it still exists', () => {
    expect(
      pickDefaultLocationId({
        locations: [older, newer, newest],
        lastUsedLocationId: 'b',
      })
    ).toBe('b');
  });

  it('falls back to the most recently created location when last-used is stale or missing', () => {
    expect(
      pickDefaultLocationId({
        locations: [older, newest, newer],
        lastUsedLocationId: 'gone',
      })
    ).toBe('c');
    expect(
      pickDefaultLocationId({ locations: [older, newest, newer] })
    ).toBe('c');
  });

  it('uses updated_at when no created_at exists, and the first listed when no timestamps exist', () => {
    expect(
      mostRecentLocationId([
        { id: 'x', updated_at: '2026-02-01T00:00:00Z' },
        { id: 'y', updated_at: '2026-03-01T00:00:00Z' },
      ])
    ).toBe('y');
    expect(mostRecentLocationId([{ id: 'x' }, { id: 'y' }])).toBe('x');
    expect(
      mostRecentLocationId([
        { id: 'x', created_at: 'not a date' },
        { id: 'y' },
      ])
    ).toBe('x');
  });

  it('lets an explicit initialLocationId win over last-used and newest', () => {
    expect(
      pickDefaultLocationId({
        locations: [older, newer, newest],
        initialLocationId: 'a',
        lastUsedLocationId: 'b',
      })
    ).toBe('a');
  });

  it('ignores an initialLocationId that is not in the list', () => {
    expect(
      pickDefaultLocationId({
        locations: [older, newest],
        initialLocationId: 'missing',
      })
    ).toBe('c');
  });

  it('keeps a valid location already on the form (draft or merchant pick)', () => {
    expect(
      pickDefaultLocationId({
        locations: [older, newer, newest],
        currentLocationId: 'a',
        lastUsedLocationId: 'b',
      })
    ).toBe('a');
  });

  it('replaces a form location that no longer exists', () => {
    expect(
      pickDefaultLocationId({
        locations: [older, newest],
        currentLocationId: 'deleted',
        lastUsedLocationId: 'a',
      })
    ).toBe('a');
  });

  it('returns empty when there are no locations', () => {
    expect(pickDefaultLocationId({ locations: [] })).toBe('');
    expect(
      pickDefaultLocationId({ locations: [], initialLocationId: 'a' })
    ).toBe('');
  });
});

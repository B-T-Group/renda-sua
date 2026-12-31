import { pauseSwitchBlocks } from './location-pause.util';

describe('pauseSwitchBlocks', () => {
  const now = Date.parse('2026-12-22T12:00:00.000Z');

  it('does not block when the switch is on', () => {
    expect(pauseSwitchBlocks(true, null, now)).toBe(false);
    expect(pauseSwitchBlocks(undefined, null, now)).toBe(false);
  });

  it('blocks an indefinite pause', () => {
    expect(pauseSwitchBlocks(false, null, now)).toBe(true);
  });

  it('blocks until the expiry and then stops', () => {
    expect(pauseSwitchBlocks(false, '2026-12-22T13:00:00.000Z', now)).toBe(true);
    expect(pauseSwitchBlocks(false, '2026-12-22T11:00:00.000Z', now)).toBe(false);
  });

  it('stops blocking at the exact expiry instant', () => {
    expect(pauseSwitchBlocks(false, '2026-12-22T12:00:00.000Z', now)).toBe(false);
  });

  it('keeps a pause with an unreadable expiry in force', () => {
    expect(pauseSwitchBlocks(false, 'not-a-date', now)).toBe(true);
    expect(pauseSwitchBlocks(false, '', now)).toBe(true);
  });
});

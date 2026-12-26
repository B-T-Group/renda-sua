import {
  locationRowPauseBlocks,
  pauseSwitchBlocks,
} from './location-pause.util';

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
});

describe('locationRowPauseBlocks', () => {
  const now = Date.parse('2026-12-22T12:00:00.000Z');

  it('blocks when any location in a mixed-store cart is paused', () => {
    const open = {
      accepting_orders: true,
      paused_until: null,
      business: { accepting_orders: true, paused_until: null },
    };
    const paused = {
      accepting_orders: false,
      paused_until: null,
      business: { accepting_orders: true, paused_until: null },
    };
    expect(locationRowPauseBlocks(open, now)).toBe(false);
    expect(locationRowPauseBlocks(paused, now)).toBe(true);
  });
});

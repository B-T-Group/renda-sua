import { boostLocationIsEmpty, resolveBoostLocationSelection } from './boostLocationChoice';

const primaryEmpty = { id: 'blasong', is_primary: true, has_active_inventory: false };
const secondWithItems = { id: 'coachblaise', is_primary: false, has_active_inventory: true };

describe('resolveBoostLocationSelection', () => {
  it('preselects default_location_id when the primary store has no active items', () => {
    const s = resolveBoostLocationSelection([primaryEmpty, secondWithItems], 'coachblaise');
    expect(s.defaultId).toBe('coachblaise');
    expect(s.noneAdvertisable).toBe(false);
    expect(s.inventoryKnown).toBe(true);
  });

  it('falls back to the first store with active items when default_location_id is missing or empty', () => {
    const s = resolveBoostLocationSelection([primaryEmpty, secondWithItems], undefined as unknown as null);
    expect(s.inventoryKnown).toBe(true);
    expect(s.defaultId).toBe('coachblaise');
    const bad = resolveBoostLocationSelection([primaryEmpty, secondWithItems], 'blasong');
    expect(bad.defaultId).toBe('coachblaise');
  });

  it('reports none advertisable when every store has no active items', () => {
    const s = resolveBoostLocationSelection([primaryEmpty, { id: 'x', has_active_inventory: false }], null);
    expect(s.noneAdvertisable).toBe(true);
    expect(s.defaultId).toBeNull();
  });

  it('keeps the old primary-first default on an older backend without inventory flags', () => {
    const s = resolveBoostLocationSelection([{ id: 'a' }, { id: 'b', is_primary: true }], undefined);
    expect(s.inventoryKnown).toBe(false);
    expect(s.defaultId).toBe('b');
    expect(s.noneAdvertisable).toBe(false);
  });

  it('marks only stores explicitly flagged as having no active items', () => {
    expect(boostLocationIsEmpty(primaryEmpty)).toBe(true);
    expect(boostLocationIsEmpty(secondWithItems)).toBe(false);
    expect(boostLocationIsEmpty({ id: 'legacy' })).toBe(false);
  });
});

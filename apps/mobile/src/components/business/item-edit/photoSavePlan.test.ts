import { describe, expect, it } from 'vitest';
import { planPhotoSave } from './photoSavePlan';

describe('planPhotoSave', () => {
  it('does nothing when nothing changed', () => {
    expect(planPhotoSave({ currentCoverId: 'a', nextCoverId: 'a', deleteIds: [] })).toEqual({ setCoverId: null, deleteIds: [] });
  });
  it('sets the new cover before deleting the old one', () => {
    expect(planPhotoSave({ currentCoverId: 'a', nextCoverId: 'b', deleteIds: ['a', 'a'] })).toEqual({
      setCoverId: 'b',
      deleteIds: ['a'],
    });
  });
  it('never makes a deleted photo the cover', () => {
    expect(planPhotoSave({ currentCoverId: null, nextCoverId: 'b', deleteIds: ['b'] }).setCoverId).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';
import { readyInMinutesToSend, readyInRequired } from './goodsReadyIn';

describe('readyInMinutesToSend', () => {
  it('sends the picked minutes for goods by default', () => {
    expect(
      readyInMinutesToSend({ storePayAfter: false, markMyself: false, goods: true, minutes: 45 })
    ).toBe(45);
  });

  it('sends nothing when the business will mark a goods order ready itself', () => {
    expect(
      readyInMinutesToSend({ storePayAfter: false, markMyself: true, goods: true, minutes: 30 })
    ).toBeUndefined();
  });

  it('ignores mark-myself for food orders', () => {
    expect(
      readyInMinutesToSend({ storePayAfter: false, markMyself: true, goods: false, minutes: 30 })
    ).toBe(30);
  });

  it('sends nothing for store pay-after goods', () => {
    expect(
      readyInMinutesToSend({ storePayAfter: true, markMyself: false, goods: false, minutes: 30 })
    ).toBeUndefined();
  });

  it('sends nothing when the minutes are invalid', () => {
    expect(
      readyInMinutesToSend({ storePayAfter: false, markMyself: false, goods: true, minutes: null })
    ).toBeUndefined();
  });
});

describe('readyInRequired', () => {
  it('requires a time for food and for goods unless marked manually', () => {
    expect(readyInRequired({ storePayAfter: false, markMyself: false, goods: false })).toBe(true);
    expect(readyInRequired({ storePayAfter: false, markMyself: false, goods: true })).toBe(true);
    expect(readyInRequired({ storePayAfter: false, markMyself: true, goods: true })).toBe(false);
    expect(readyInRequired({ storePayAfter: false, markMyself: true, goods: false })).toBe(true);
    expect(readyInRequired({ storePayAfter: true, markMyself: false, goods: false })).toBe(false);
  });
});

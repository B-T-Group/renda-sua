import { describe, expect, it } from 'vitest';
import {
  getBusinessRentalRequestCount,
  publishBusinessRentalRequestCount,
} from './businessRentalRequestCount';

describe('business rental request count', () => {
  it('keeps the last published count, never negative', () => {
    publishBusinessRentalRequestCount(3);
    expect(getBusinessRentalRequestCount()).toBe(3);
    publishBusinessRentalRequestCount(-2);
    expect(getBusinessRentalRequestCount()).toBe(0);
  });
});

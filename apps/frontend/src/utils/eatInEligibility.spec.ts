import { preflightGroupsAllowEatIn } from './eatInEligibility';

describe('preflightGroupsAllowEatIn', () => {
  it('uses the server eat_in_eligible flag, so restaurant drinks can be eaten in', () => {
    expect(
      preflightGroupsAllowEatIn([{ all_cooked_food: false, eat_in_eligible: true }])
    ).toBe(true);
  });

  it('respects eat_in_eligible=false even when every line is cooked food (pickup not allowed)', () => {
    expect(
      preflightGroupsAllowEatIn([{ all_cooked_food: true, eat_in_eligible: false }])
    ).toBe(false);
  });

  it('does not infer eat-in from cooked food when the server flag is missing', () => {
    expect(preflightGroupsAllowEatIn([{ all_cooked_food: true }])).toBe(false);
    expect(preflightGroupsAllowEatIn([{ all_cooked_food: false }])).toBe(false);
  });

  it('needs every group to allow eat-in, and at least one group', () => {
    expect(
      preflightGroupsAllowEatIn([
        { eat_in_eligible: true },
        { eat_in_eligible: false },
      ])
    ).toBe(false);
    expect(preflightGroupsAllowEatIn([])).toBe(false);
    expect(preflightGroupsAllowEatIn(undefined)).toBe(false);
  });
});

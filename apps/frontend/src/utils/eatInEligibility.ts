type EatInGroup = {
  /** Payment/fulfilment flag; does not determine dine-in eligibility. */
  all_cooked_food?: boolean | null;
  /** Server rule: pickup-eligible and every line is sold by a restaurant location. */
  eat_in_eligible?: boolean | null;
};

/**
 * Whether checkout may offer Eat in for these preflight groups.
 * Only the server's eat_in_eligible flag enables it; missing data hides it.
 */
export function preflightGroupsAllowEatIn(
  groups: ReadonlyArray<EatInGroup> | null | undefined
): boolean {
  const list = groups ?? [];
  if (list.length === 0) return false;
  return list.every((g) => g.eat_in_eligible === true);
}

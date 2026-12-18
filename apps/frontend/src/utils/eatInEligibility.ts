type EatInGroup = {
  all_cooked_food?: boolean | null;
  /** Server rule (newer backends): pickup-eligible and all cooked food or all from a restaurant location. */
  eat_in_eligible?: boolean | null;
};

/**
 * Whether checkout may offer Eat in for these preflight groups.
 * Prefers the server's eat_in_eligible (cooked food OR restaurant location);
 * falls back to all_cooked_food when talking to an older backend.
 */
export function preflightGroupsAllowEatIn(
  groups: ReadonlyArray<EatInGroup> | null | undefined
): boolean {
  const list = groups ?? [];
  if (list.length === 0) return false;
  return list.every((g) =>
    typeof g.eat_in_eligible === 'boolean'
      ? g.eat_in_eligible
      : g.all_cooked_food === true
  );
}

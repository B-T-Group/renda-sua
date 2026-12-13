/**
 * Splits business order actions into the prominent main action and the rest.
 * The main action is the first action flagged primary; otherwise the first
 * non-cancel action; otherwise (cancel only) there is no main action.
 */
export function splitBusinessActionBar<T extends { id: string; primary?: boolean }>(
  actions: T[]
): { main: T | null; secondary: T[] } {
  if (actions.length === 0) return { main: null, secondary: [] };
  const main =
    actions.find((a) => a.primary) ?? actions.find((a) => a.id !== 'cancel') ?? null;
  return { main, secondary: actions.filter((a) => a !== main) };
}

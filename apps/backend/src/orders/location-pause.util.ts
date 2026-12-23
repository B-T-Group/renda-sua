/** True when a pause switch is off and has not yet expired. */
export function pauseSwitchBlocks(
  accepting: boolean | null | undefined,
  pausedUntil: string | null | undefined,
  now = Date.now()
): boolean {
  if (accepting !== false) return false;
  if (!pausedUntil) return true;
  const until = new Date(pausedUntil).getTime();
  if (Number.isNaN(until)) return true;
  return until > now;
}

type PauseSwitchFields = {
  accepting_orders?: boolean | null;
  paused_until?: string | null;
};

/** Business-wide pause or this location's pause. */
export function locationRowPauseBlocks(
  loc:
    | (PauseSwitchFields & { business?: PauseSwitchFields | null })
    | null
    | undefined,
  now = Date.now()
): boolean {
  if (!loc) return false;
  return (
    pauseSwitchBlocks(loc.business?.accepting_orders, loc.business?.paused_until, now) ||
    pauseSwitchBlocks(loc.accepting_orders, loc.paused_until, now)
  );
}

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

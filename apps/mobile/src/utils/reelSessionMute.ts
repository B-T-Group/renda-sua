/** In-memory mute preference for the Reels feed (defaults muted). */
let sessionMuted = true;

export function getReelSessionMuted(): boolean {
  return sessionMuted;
}

export function setReelSessionMuted(muted: boolean): void {
  sessionMuted = muted;
}

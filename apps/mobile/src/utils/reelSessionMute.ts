/** In-memory mute preference for the Reels feed (defaults unmuted). */
let sessionMuted = false;

export function getReelSessionMuted(): boolean {
  return sessionMuted;
}

export function setReelSessionMuted(muted: boolean): void {
  sessionMuted = muted;
}

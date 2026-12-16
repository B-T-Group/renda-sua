import AsyncStorage from '@react-native-async-storage/async-storage';
import type { AgentTutorialTrack } from './agentHomeMode';

/** Local-only "seen" state for the earn tutorial, per user and track. */
export function agentTutorialKey(
  userId: string,
  track: AgentTutorialTrack
): string {
  return `agent_earn_tutorial_seen_v1:${userId}:${track}`;
}

export async function unseenTutorialTracks(
  userId: string,
  tracks: AgentTutorialTrack[]
): Promise<AgentTutorialTrack[]> {
  const out: AgentTutorialTrack[] = [];
  for (const track of tracks) {
    try {
      if ((await AsyncStorage.getItem(agentTutorialKey(userId, track))) !== '1')
        out.push(track);
    } catch {
      // Storage unavailable: skip the tutorial rather than nag every time.
    }
  }
  return out;
}

export async function markTutorialSeen(
  userId: string,
  tracks: AgentTutorialTrack[]
): Promise<void> {
  await Promise.all(
    tracks.map((track) =>
      AsyncStorage.setItem(agentTutorialKey(userId, track), '1').catch(
        () => undefined
      )
    )
  );
}

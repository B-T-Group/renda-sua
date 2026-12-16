import AsyncStorage from '@react-native-async-storage/async-storage';
import type { BusinessTutorialTrack } from './businessHomeMode';

/** Local-only "seen" state for the business focus tutorial, per user and track. */
export function businessTutorialKey(
  userId: string,
  track: BusinessTutorialTrack
): string {
  return `business_focus_tutorial_seen_v1:${userId}:${track}`;
}

export async function unseenBusinessTutorialTracks(
  userId: string,
  tracks: BusinessTutorialTrack[]
): Promise<BusinessTutorialTrack[]> {
  const out: BusinessTutorialTrack[] = [];
  for (const track of tracks) {
    try {
      if ((await AsyncStorage.getItem(businessTutorialKey(userId, track))) !== '1')
        out.push(track);
    } catch {
      // Storage unavailable: skip the tutorial rather than nag every time.
    }
  }
  return out;
}

export async function markBusinessTutorialSeen(
  userId: string,
  tracks: BusinessTutorialTrack[]
): Promise<void> {
  await Promise.all(
    tracks.map((track) =>
      AsyncStorage.setItem(businessTutorialKey(userId, track), '1').catch(
        () => undefined
      )
    )
  );
}

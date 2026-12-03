import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = '@Rendasua:aiReady:dismissedReels';
const MAX_STORED = 50;

export async function readDismissedReelIds(): Promise<Set<string>> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return new Set(Array.isArray(parsed) ? parsed.filter((v) => typeof v === 'string') : []);
  } catch {
    return new Set();
  }
}

export async function dismissReelCard(reelId: string): Promise<void> {
  try {
    const ids = [...(await readDismissedReelIds()), reelId];
    await AsyncStorage.setItem(KEY, JSON.stringify(ids.slice(-MAX_STORED)));
  } catch {
    // Best effort: the card also expires on its own after a week.
  }
}

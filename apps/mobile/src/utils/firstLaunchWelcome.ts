import AsyncStorage from '@react-native-async-storage/async-storage';

export const FIRST_LAUNCH_WELCOME_KEY =
  '@RendasuaAgent:firstLaunchWelcomeSeen:v1';

let cached: boolean | null = null;
let pending: Promise<boolean> | null = null;

export function peekFirstLaunchWelcome(): boolean | null {
  return cached;
}

/** Reads the flag once per cold start; the first launch keeps its heading for that launch. */
export function loadFirstLaunchWelcome(): Promise<boolean> {
  if (!pending) {
    pending = AsyncStorage.getItem(FIRST_LAUNCH_WELCOME_KEY)
      .then((value) => value === null)
      .catch(() => false)
      .then((first) => {
        cached = first;
        return first;
      });
  }
  return pending;
}

export function markFirstLaunchWelcomeSeen(): void {
  void AsyncStorage.setItem(FIRST_LAUNCH_WELCOME_KEY, '1').catch(
    () => undefined
  );
}

/** Simulates a new cold start while keeping persisted storage. */
export function resetFirstLaunchWelcomeForTests() {
  cached = null;
  pending = null;
}

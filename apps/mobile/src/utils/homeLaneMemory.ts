import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import type { HomeLane } from '../components/client/HomeLaneSwitcher';
import { laneFromSegment, type HomeLaneSegment } from './homeLaneSegment';

/**
 * Remembers the last Home lane (Rentals, Exports, Shop, Food) per account, so opening
 * Home again shows the lane the user last used instead of always falling back to Shop.
 * Local only: one AsyncStorage entry holding a map of account key -> lane.
 */
export const HOME_LANE_MEMORY_KEY = '@RendasuaAgent:homeLane:last_v1';

const LANES: readonly HomeLane[] = ['rentals', 'exports', 'shop', 'food'];

type LaneMap = Record<string, HomeLane>;

let memory: LaneMap = {};
let hydrated = false;
let hydratePromise: Promise<void> | null = null;
const listeners = new Set<() => void>();

function notify(): void {
  listeners.forEach((listener) => listener());
}

export function isHomeLane(value: unknown): value is HomeLane {
  return typeof value === 'string' && (LANES as readonly string[]).includes(value);
}

/** Account key: the signed-in user id, or `guest` when signed out. */
export function homeLaneAccountKey(
  isAuthenticated: boolean,
  userId: string | null | undefined
): string {
  return isAuthenticated && userId ? `user:${userId}` : 'guest';
}

function parseMap(raw: string | null): LaneMap {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: LaneMap = {};
    for (const [key, value] of Object.entries(parsed ?? {})) {
      if (isHomeLane(value)) out[key] = value;
    }
    return out;
  } catch {
    return {};
  }
}

/** Loads the saved lanes once. Called from RootStore.hydrate before the app renders. */
export function hydrateHomeLaneMemory(): Promise<void> {
  if (hydrated) return Promise.resolve();
  if (!hydratePromise) {
    hydratePromise = AsyncStorage.getItem(HOME_LANE_MEMORY_KEY)
      .then((raw) => {
        // Keep lanes written before hydration finished.
        memory = { ...parseMap(raw), ...memory };
      })
      .catch(() => undefined)
      .then(() => {
        hydrated = true;
        notify();
      });
  }
  return hydratePromise;
}

export function getRememberedHomeLane(accountKey: string): HomeLane | null {
  return memory[accountKey] ?? null;
}

export function rememberHomeLane(accountKey: string, lane: HomeLane): void {
  if (memory[accountKey] === lane) return;
  memory = { ...memory, [accountKey]: lane };
  notify();
  void AsyncStorage.setItem(HOME_LANE_MEMORY_KEY, JSON.stringify(memory)).catch(
    () => undefined
  );
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useRememberedHomeLane(accountKey: string): HomeLane | null {
  return useSyncExternalStore(
    subscribe,
    () => getRememberedHomeLane(accountKey),
    () => getRememberedHomeLane(accountKey)
  );
}

/**
 * Lane to show on Home. An explicit route param (lane tap, deep link, "browse rentals"
 * buttons) wins; otherwise the remembered lane; otherwise Shop.
 */
export function resolveHomeLane(
  explicitSegment: HomeLaneSegment | string | undefined,
  remembered: HomeLane | null
): HomeLane {
  if (
    explicitSegment === 'all' ||
    explicitSegment === 'food' ||
    explicitSegment === 'rentals' ||
    explicitSegment === 'exports'
  ) {
    return laneFromSegment(explicitSegment);
  }
  return remembered && isHomeLane(remembered) ? remembered : 'shop';
}

/** Test helper. */
export function __resetHomeLaneMemoryForTests(): void {
  memory = {};
  hydrated = false;
  hydratePromise = null;
}

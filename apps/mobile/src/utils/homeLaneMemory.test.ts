import { beforeEach, describe, expect, it } from 'vitest';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  HOME_LANE_MEMORY_KEY,
  __resetHomeLaneMemoryForTests,
  getRememberedHomeLane,
  homeLaneAccountKey,
  hydrateHomeLaneMemory,
  rememberHomeLane,
  resolveHomeLane,
} from './homeLaneMemory';

describe('homeLaneMemory', () => {
  beforeEach(async () => {
    __resetHomeLaneMemoryForTests();
    await AsyncStorage.clear();
  });

  it('keys by signed-in user id and falls back to guest', () => {
    expect(homeLaneAccountKey(true, 'u1')).toBe('user:u1');
    expect(homeLaneAccountKey(false, 'u1')).toBe('guest');
    expect(homeLaneAccountKey(true, null)).toBe('guest');
  });

  it('remembers the lane per account across restarts', async () => {
    rememberHomeLane('user:u1', 'food');
    rememberHomeLane('user:u2', 'rentals');
    rememberHomeLane('guest', 'exports');
    await Promise.resolve();
    await Promise.resolve();
    const raw = await AsyncStorage.getItem(HOME_LANE_MEMORY_KEY);
    expect(JSON.parse(raw ?? '{}')).toEqual({
      'user:u1': 'food',
      'user:u2': 'rentals',
      guest: 'exports',
    });

    __resetHomeLaneMemoryForTests();
    await hydrateHomeLaneMemory();
    expect(getRememberedHomeLane('user:u1')).toBe('food');
    expect(getRememberedHomeLane('user:u2')).toBe('rentals');
    expect(getRememberedHomeLane('guest')).toBe('exports');
    expect(getRememberedHomeLane('user:u3')).toBeNull();
  });

  it('ignores invalid saved values', async () => {
    await AsyncStorage.setItem(
      HOME_LANE_MEMORY_KEY,
      JSON.stringify({ 'user:u1': 'services', 'user:u2': 'food' })
    );
    await hydrateHomeLaneMemory();
    expect(getRememberedHomeLane('user:u1')).toBeNull();
    expect(getRememberedHomeLane('user:u2')).toBe('food');
  });

  it('ignores corrupt storage', async () => {
    await AsyncStorage.setItem(HOME_LANE_MEMORY_KEY, '{not json');
    await hydrateHomeLaneMemory();
    expect(getRememberedHomeLane('guest')).toBeNull();
  });

  describe('resolveHomeLane', () => {
    it('lets an explicit route param win over the remembered lane', () => {
      expect(resolveHomeLane('all', 'food')).toBe('shop');
      expect(resolveHomeLane('rentals', 'food')).toBe('rentals');
      expect(resolveHomeLane('exports', null)).toBe('exports');
    });

    it('restores the remembered lane when there is no route param', () => {
      expect(resolveHomeLane(undefined, 'food')).toBe('food');
      expect(resolveHomeLane(undefined, 'rentals')).toBe('rentals');
    });

    it('falls back to Shop when nothing valid is remembered', () => {
      expect(resolveHomeLane(undefined, null)).toBe('shop');
    });

    it('treats any route param as explicit, mapping unknown values to Shop', () => {
      expect(resolveHomeLane('bogus', 'rentals')).toBe('shop');
      expect(resolveHomeLane('shop', 'rentals')).toBe('shop');
    });
  });
});

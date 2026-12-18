import { beforeEach, describe, expect, it, vi } from 'vitest';

const store = new Map<string, string>();

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: vi.fn(async (key: string) => store.get(key) ?? null),
    setItem: vi.fn(async (key: string, value: string) => {
      store.set(key, value);
    }),
    removeItem: vi.fn(async (key: string) => {
      store.delete(key);
    }),
  },
}));

import {
  clearOrderAlertsTodoCompleted,
  isOrderAlertsTodoCompleted,
  markOrderAlertsTodoCompleted,
} from './orderAlertsTodoStorage';

describe('orderAlertsTodoStorage', () => {
  beforeEach(() => {
    store.clear();
  });

  it('defaults to false before notification preferences are visited', async () => {
    expect(await isOrderAlertsTodoCompleted()).toBe(false);
  });

  it('persists completion after markOrderAlertsTodoCompleted', async () => {
    await markOrderAlertsTodoCompleted();
    expect(await isOrderAlertsTodoCompleted()).toBe(true);
  });

  it('resets when cleared', async () => {
    await markOrderAlertsTodoCompleted();
    await clearOrderAlertsTodoCompleted();
    expect(await isOrderAlertsTodoCompleted()).toBe(false);
  });
});

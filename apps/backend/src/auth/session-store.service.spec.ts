jest.mock('redis', () => ({
  createClient: jest.fn(),
}));

import { createClient } from 'redis';
import { SessionStoreService, SessionData } from './session-store.service';

const createClientMock = createClient as jest.Mock;

function redisAbortError(): Error {
  const error = new Error();
  error.stack = [
    'Error',
    '    at AbortSignal.? (node_modules/redis/node_modules/@redis/client/lib/client/commands-queue.ts:298:13)',
  ].join('\n');
  return error;
}

function createRedisApi() {
  return {
    isReady: true,
    isOpen: true,
    set: jest.fn().mockResolvedValue('OK'),
    exists: jest.fn().mockResolvedValue(0),
    get: jest.fn().mockResolvedValue(null),
    getDel: jest.fn().mockResolvedValue(null),
    setEx: jest.fn().mockResolvedValue('OK'),
    del: jest.fn().mockResolvedValue(1),
    sAdd: jest.fn().mockResolvedValue(1),
    sRem: jest.fn().mockResolvedValue(1),
    sMembers: jest.fn().mockResolvedValue([]),
    expire: jest.fn().mockResolvedValue(1),
    multi: jest.fn(() => ({
      del: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    })),
    connect: jest.fn().mockResolvedValue(undefined),
    quit: jest.fn().mockResolvedValue(undefined),
    on: jest.fn(),
    off: jest.fn(),
  };
}

function sessionData(overrides: Partial<SessionData> = {}): SessionData {
  return {
    userId: 'user-1',
    auth0RefreshToken: 'refresh',
    auth0AccessToken: 'access',
    createdAt: 1,
    lastRefreshedAt: 1,
    ...overrides,
  };
}

async function captureUnhandledRejections(
  work: () => Promise<void>
): Promise<unknown[]> {
  const unhandled: unknown[] = [];
  const onUnhandled = (reason: unknown) => {
    unhandled.push(reason);
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    await work();
    await new Promise((resolve) => setImmediate(resolve));
    await new Promise((resolve) => setImmediate(resolve));
    return unhandled;
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
}

describe('SessionStoreService', () => {
  const originalNodeEnv = process.env.NODE_ENV;
  const originalJwt = process.env.JWT_SECRET;
  const originalSessionKey = process.env.SESSION_ENCRYPTION_KEY;
  const stores: SessionStoreService[] = [];

  beforeEach(() => {
    process.env.NODE_ENV = 'development';
    process.env.JWT_SECRET = 'dev-session-secret';
    delete process.env.SESSION_ENCRYPTION_KEY;
  });

  afterEach(async () => {
    process.env.NODE_ENV = originalNodeEnv;
    process.env.JWT_SECRET = originalJwt;
    if (originalSessionKey === undefined) {
      delete process.env.SESSION_ENCRYPTION_KEY;
    } else {
      process.env.SESSION_ENCRYPTION_KEY = originalSessionKey;
    }
    await Promise.all(stores.splice(0).map((store) => store.onModuleDestroy()));
    jest.clearAllMocks();
  });

  function memoryStore() {
    const store = new SessionStoreService({
      get: jest.fn(() => undefined),
    } as any);
    stores.push(store);
    return store;
  }

  async function redisStore(redisApi = createRedisApi()) {
    createClientMock.mockReturnValue(redisApi);
    const store = new SessionStoreService({
      get: jest.fn((key: string) =>
        key === 'redis' ? { host: 'localhost', port: 6379 } : undefined
      ),
    } as any);
    stores.push(store);
    await Promise.resolve();
    const pendingConnect = redisApi.connect.mock.results[0]?.value;
    if (pendingConnect) await pendingConnect;
    return { store, redisApi };
  }

  it('requires a 32-byte SESSION_ENCRYPTION_KEY in production', () => {
    process.env.NODE_ENV = 'production';
    delete process.env.SESSION_ENCRYPTION_KEY;
    expect(() => memoryStore()).toThrow(/SESSION_ENCRYPTION_KEY is required/);
  });

  it('round-trips session data through in-memory encryption', async () => {
    const store = memoryStore();
    await store.createSession('sid-1', sessionData({ familyId: 'fam-1' }));
    await expect(store.getSession('sid-1')).resolves.toMatchObject({
      userId: 'user-1',
      familyId: 'fam-1',
    });
  });

  it('returns null and deletes a session that cannot be decrypted', async () => {
    const store = memoryStore();
    (store as any).inMemoryStore.set('sid-bad', 'not:valid:ciphertext');
    await expect(store.getSession('sid-bad')).resolves.toBeNull();
    expect((store as any).inMemoryStore.has('sid-bad')).toBe(false);
  });

  it('deletes an undecryptable Redis session without recursing through getSession', async () => {
    const { store, redisApi } = await redisStore();
    redisApi.get.mockResolvedValue('not:valid:ciphertext');

    await expect(store.getSession('sid-bad')).resolves.toBeNull();

    expect(redisApi.del).toHaveBeenCalledWith('session:sid-bad');
    expect(redisApi.get.mock.calls.length).toBeLessThan(5);
    expect(redisApi.sRem).not.toHaveBeenCalled();
  });

  it('removes a readable Redis session from its family set on delete', async () => {
    const { store, redisApi } = await redisStore();
    await store.createSession('sid-1', sessionData({ familyId: 'fam-1' }));
    const stored = redisApi.setEx.mock.calls[0][2] as string;
    redisApi.get.mockResolvedValue(stored);

    await store.deleteSession('sid-1');

    expect(redisApi.del).toHaveBeenCalledWith('session:sid-1');
    expect(redisApi.sRem).toHaveBeenCalledWith('session-family:fam-1', 'sid-1');
  });

  it('rotates a live session and retires the previous id', async () => {
    const store = memoryStore();
    await store.createSession('sid-old', sessionData({ familyId: 'fam-1' }));

    const newId = await store.rotateSession('sid-old');
    expect(newId).toEqual(expect.any(String));
    expect(newId).not.toBe('sid-old');

    await expect(store.getSession('sid-old')).resolves.toMatchObject({
      retired: true,
      familyId: 'fam-1',
    });
    await expect(store.getSession(newId!)).resolves.toMatchObject({
      userId: 'user-1',
      retired: false,
      familyId: 'fam-1',
    });
  });

  it('follows a recently rotated session id to the live successor', async () => {
    const store = memoryStore();
    await store.createSession('sid-old', sessionData({ familyId: 'fam-1' }));
    const newId = await store.rotateSession('sid-old');

    await expect(store.resolveLiveSession('sid-old')).resolves.toMatchObject({
      id: newId,
      data: { userId: 'user-1', retired: false },
    });
  });

  it('shares in-flight exclusive refresh work on the same family', async () => {
    const store = memoryStore();
    let runs = 0;
    const work = () => {
      runs += 1;
      return Promise.resolve(`done-${runs}`);
    };

    const [first, second] = await Promise.all([
      store.runExclusiveRefresh('fam-1', work),
      store.runExclusiveRefresh('fam-1', work),
    ]);

    expect(runs).toBe(1);
    expect(first).toBe('done-1');
    expect(second).toBe('done-1');
  });

  it('does not emit an unhandledRejection when exclusive refresh work fails', async () => {
    const store = memoryStore();
    const err = new Error('refresh failed');
    const unhandled = await captureUnhandledRejections(async () => {
      await expect(
        store.runExclusiveRefresh('fam-1', () => Promise.reject(err))
      ).rejects.toBe(err);
    });
    expect(unhandled).toEqual([]);
    await expect(
      store.runExclusiveRefresh('fam-1', async () => 'ok')
    ).resolves.toBe('ok');
  });

  it('does not emit an unhandledRejection when rotation work fails', async () => {
    const store = memoryStore();
    jest
      .spyOn(store, 'getSession')
      .mockRejectedValue(new Error('session store unavailable'));
    const unhandled = await captureUnhandledRejections(async () => {
      await expect(store.rotateSession('sid-1')).rejects.toThrow(
        'session store unavailable'
      );
    });
    expect(unhandled).toEqual([]);
  });

  it('returns the successor when a just-rotated session is presented again', async () => {
    const store = memoryStore();
    await store.createSession('sid-old', sessionData({ familyId: 'fam-1' }));
    const newId = await store.rotateSession('sid-old');

    await expect(store.rotateSession('sid-old')).resolves.toBe(newId);
    await expect(store.getSession(newId!)).resolves.toMatchObject({ userId: 'user-1' });
  });

  it('treats reuse of a retired session as an attack and wipes the family', async () => {
    const store = memoryStore();
    await store.createSession('sid-old', sessionData({ familyId: 'fam-1' }));
    const newId = await store.rotateSession('sid-old');
    const retired = await store.getSession('sid-old');
    await store.updateSession('sid-old', {
      ...retired!,
      retiredAt: Date.now() - 20_000,
    });

    await expect(store.rotateSession('sid-old')).resolves.toBeNull();
    await expect(store.getSession('sid-old')).resolves.toBeNull();
    await expect(store.getSession(newId!)).resolves.toBeNull();
  });

  it('lets a pending social code be read once, then rejects a replay', async () => {
    const store = memoryStore();
    await store.putSocialPending('code-1', 'signed-token', 60);
    await expect(store.getSocialPending('code-1')).resolves.toBe('signed-token');
    await expect(store.takeSocialPending('code-1')).resolves.toBe('signed-token');
    await expect(store.takeSocialPending('code-1')).resolves.toBeNull();
    await expect(store.getSocialPending('code-1')).resolves.toBeNull();
  });

  it('drops an expired pending social code instead of returning it', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-31T10:00:00.000Z'));
    const store = memoryStore();
    await store.putSocialPending('code-exp', 'signed-token', 5);
    jest.setSystemTime(new Date('2026-12-31T10:00:06.000Z'));
    await expect(store.takeSocialPending('code-exp')).resolves.toBeNull();
    jest.useRealTimers();
  });

  it('redeems a Redis pending social code with GETDEL so a second take misses', async () => {
    const pending = new Map<string, string>();
    const redisApi = createRedisApi();
    redisApi.setEx.mockImplementation(async (key: string, _ttl: number, value: string) => {
      pending.set(key, value);
      return 'OK';
    });
    redisApi.get.mockImplementation(async (key: string) => pending.get(key) ?? null);
    redisApi.getDel.mockImplementation(async (key: string) => {
      const value = pending.get(key) ?? null;
      pending.delete(key);
      return value;
    });
    const { store } = await redisStore(redisApi);

    await store.putSocialPending('code-redis', 'signed-token', 60);
    await expect(store.takeSocialPending('code-redis')).resolves.toBe('signed-token');
    await expect(store.takeSocialPending('code-redis')).resolves.toBeNull();
    expect(redisApi.getDel).toHaveBeenCalledWith('social-pending:code-redis');
  });

  it('falls back to memory in development when Redis SET aborts', async () => {
    const { store, redisApi } = await redisStore();
    redisApi.setEx.mockRejectedValue(redisAbortError());
    await store.createSession('sid-1', sessionData());
    await expect(store.getSession('sid-1')).resolves.toMatchObject({
      userId: 'user-1',
    });
  });
});

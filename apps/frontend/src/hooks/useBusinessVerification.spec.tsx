import { act, renderHook } from '@testing-library/react';
import { useApiClient } from './useApiClient';
import {
  clearDashboardDataCache,
  isVerificationStatusOutdated,
  markVerificationStatusOutdated,
} from '../utils/dashboardDataCache';
import { useBusinessVerification } from './useBusinessVerification';

jest.mock('./useApiClient', () => ({
  useApiClient: jest.fn(),
}));

const get = jest.fn();
const mockedUseApiClient = useApiClient as jest.Mock;

type Deferred = { resolve: (v: unknown) => void; promise: Promise<unknown> };
function deferred(): Deferred {
  let resolve!: (v: unknown) => void;
  const promise = new Promise<unknown>((r) => {
    resolve = r;
  });
  return { resolve, promise };
}

const ok = (lifecycle_status: string) => ({
  data: { success: true, data: { lifecycle_status } },
});

async function flush() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
}

describe('useBusinessVerification outdated handling', () => {
  beforeEach(() => {
    clearDashboardDataCache();
    get.mockReset();
    mockedUseApiClient.mockReturnValue({ get });
  });

  it('refetches after a request is superseded by the outdated mark, and clears outdated', async () => {
    const first = deferred();
    const second = deferred();
    const third = deferred();
    get
      .mockImplementationOnce(() => first.promise)
      .mockImplementationOnce(() => second.promise)
      .mockImplementation(() => third.promise);

    const view = renderHook(() => useBusinessVerification());
    await act(async () => {
      first.resolve(ok('created'));
    });
    await flush();
    expect(view.result.current.status).toEqual({ lifecycle_status: 'created' });

    // Dashboard refreshes (request in flight)...
    const pendingHolder: { p?: Promise<void> } = {};
    pendingHolder.p = view.result.current.refresh();
    expect(get).toHaveBeenCalledTimes(2);

    // ...then the agreement page unmounts and marks the status outdated.
    act(() => {
      markVerificationStatusOutdated();
    });
    expect(view.result.current.outdated).toBe(true);

    // The older response lands: dropped, and a follow-up refetch runs.
    second.resolve(ok('created'));
    await flush();
    await flush();
    expect(get.mock.calls.length).toBe(3);

    await act(async () => {
      third.resolve(ok('active'));
      await pendingHolder.p;
    });
    await flush();
    expect(view.result.current.status).toEqual({ lifecycle_status: 'active' });
    expect(view.result.current.outdated).toBe(false);
    expect(isVerificationStatusOutdated()).toBe(false);

    const settledCalls = get.mock.calls.length;
    await flush();
    await flush();
    expect(get.mock.calls.length).toBe(settledCalls);
  });

  it('refetches when the status is marked outdated while nothing is in flight', async () => {
    get.mockResolvedValue(ok('created'));
    const view = renderHook(() => useBusinessVerification());
    await flush();
    expect(get).toHaveBeenCalledTimes(1);

    get.mockResolvedValue(ok('active'));
    await act(async () => {
      markVerificationStatusOutdated();
    });
    await flush();
    await flush();

    expect(get).toHaveBeenCalledTimes(2);
    expect(view.result.current.status).toEqual({ lifecycle_status: 'active' });
    expect(view.result.current.outdated).toBe(false);

    await flush();
    await flush();
    expect(get).toHaveBeenCalledTimes(2);
  });
});

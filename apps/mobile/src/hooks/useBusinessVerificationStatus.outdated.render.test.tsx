import { act, renderHook } from '@testing-library/react-native';
import { businessVerificationApi } from '../services/businessVerificationApi';
import {
  clearDashboardDataCache,
  isVerificationStatusOutdated,
  markVerificationStatusOutdated,
  setVerificationStatusCache,
} from '../utils/dashboardDataCache';
import { useBusinessVerificationStatus } from './useBusinessVerificationStatus';

jest.mock('../services/businessVerificationApi', () => ({
  businessVerificationApi: { getStatus: jest.fn() },
}));

const getStatus = businessVerificationApi.getStatus as jest.Mock;

type Deferred = { resolve: (v: unknown) => void; promise: Promise<unknown> };
function deferred(): Deferred {
  let resolve!: (v: unknown) => void;
  const promise = new Promise<unknown>((r) => {
    resolve = r;
  });
  return { resolve, promise };
}

const before = { lifecycle_status: 'created' };
const after = { lifecycle_status: 'active' };

async function flush() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
}

describe('useBusinessVerificationStatus outdated handling', () => {
  beforeEach(() => {
    clearDashboardDataCache();
    getStatus.mockReset();
  });

  it('refetches after a request is superseded by the outdated mark, and clears outdated', async () => {
    const first = deferred();
    const second = deferred();
    const third = deferred();
    getStatus
      .mockImplementationOnce(() => first.promise)
      .mockImplementationOnce(() => second.promise)
      .mockImplementationOnce(() => third.promise);

    const view = await renderHook(() => useBusinessVerificationStatus());
    // Initial load settles.
    await act(async () => {
      first.resolve({ success: true, data: before });
    });
    await flush();
    expect(view.result.current.status).toEqual(before);

    // Home refetches on return (request in flight)...
    let pending!: Promise<void>;
    pending = view.result.current.refetch({ silent: true });
    expect(getStatus).toHaveBeenCalledTimes(2);

    // ...then leaving the agreement screen marks the status outdated.
    await act(async () => {
      markVerificationStatusOutdated();
    });
    expect(view.result.current.outdated).toBe(true);

    // The older response lands: it is dropped and a follow-up refetch starts.
    second.resolve({ success: true, data: before });
    await flush();
    await flush();
    expect(getStatus).toHaveBeenCalledTimes(3);

    await act(async () => {
      third.resolve({ success: true, data: after });
      await pending;
    });
    await flush();
    expect(view.result.current.status).toEqual(after);
    expect(view.result.current.outdated).toBe(false);
    expect(isVerificationStatusOutdated()).toBe(false);

    // Settled: no extra requests afterwards.
    await flush();
    expect(getStatus).toHaveBeenCalledTimes(3);
  });

  it('refetches when the status is marked outdated while nothing is in flight', async () => {
    getStatus.mockResolvedValue({ success: true, data: before });
    const view = await renderHook(() => useBusinessVerificationStatus());
    await flush();
    expect(getStatus).toHaveBeenCalledTimes(1);
    expect(view.result.current.outdated).toBe(false);

    getStatus.mockResolvedValue({ success: true, data: after });
    await act(async () => {
      markVerificationStatusOutdated();
    });
    await flush();
    await flush();

    expect(getStatus).toHaveBeenCalledTimes(2);
    expect(view.result.current.status).toEqual(after);
    expect(view.result.current.outdated).toBe(false);

    // No loop: stays settled without more requests.
    await flush();
    await flush();
    expect(getStatus).toHaveBeenCalledTimes(2);
  });

  it('shares one request when several hook instances see the outdated mark', async () => {
    getStatus.mockResolvedValue({ success: true, data: before });
    setVerificationStatusCache(before as never);
    const a = await renderHook(() => useBusinessVerificationStatus());
    const b = await renderHook(() => useBusinessVerificationStatus());
    await flush();
    const callsAfterMount = getStatus.mock.calls.length;

    const d = deferred();
    getStatus.mockImplementationOnce(() => d.promise);
    await act(async () => {
      markVerificationStatusOutdated();
    });
    await flush();
    expect(getStatus.mock.calls.length).toBe(callsAfterMount + 1);

    await act(async () => {
      d.resolve({ success: true, data: after });
    });
    await flush();
    expect(a.result.current.outdated).toBe(false);
    expect(b.result.current.outdated).toBe(false);
    expect(getStatus.mock.calls.length).toBe(callsAfterMount + 1);
  });
});

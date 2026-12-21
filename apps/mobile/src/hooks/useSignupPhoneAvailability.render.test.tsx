import { act, renderHook } from '@testing-library/react-native';
import { getPhoneAvailability } from '../services/publicAuthApi';
import { useSignupPhoneAvailability } from './useSignupPhoneAvailability';

jest.mock('../services/publicAuthApi', () => ({
  __esModule: true,
  getPhoneAvailability: jest.fn(),
}));

const check = jest.mocked(getPhoneAvailability);

async function advance(ms: number) {
  await act(async () => {
    jest.advanceTimersByTime(ms);
  });
  await act(async () => {
    await Promise.resolve();
  });
}

describe('useSignupPhoneAvailability', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    check.mockReset();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('does not call the API when the phone is empty or invalid', async () => {
    const view = await renderHook(({ p }: { p: string | null }) => useSignupPhoneAvailability(p), {
      initialProps: { p: null },
    });
    await advance(1000);
    expect(check).not.toHaveBeenCalled();
    expect(view.result.current).toEqual({ phoneTaken: false, checkingPhone: false });
  });

  it('debounces 400ms and reports a taken number', async () => {
    check.mockResolvedValue({ taken: true });
    const view = await renderHook(() => useSignupPhoneAvailability('+15145550000'));
    await advance(399);
    expect(check).not.toHaveBeenCalled();
    await advance(1);
    expect(check).toHaveBeenCalledWith('+15145550000');
    await advance(0);
    expect(view.result.current).toEqual({ phoneTaken: true, checkingPhone: false });
  });

  it('ignores a stale response after the number changes', async () => {
    let resolveFirst: (v: { taken: boolean }) => void = () => undefined;
    check
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirst = resolve;
          })
      )
      .mockResolvedValueOnce({ taken: false });
    const view = await renderHook(({ p }: { p: string }) => useSignupPhoneAvailability(p), {
      initialProps: { p: '+15145550000' },
    });
    await advance(400);
    await view.rerender({ p: '+15145550001' });
    await act(async () => {
      resolveFirst({ taken: true });
      await Promise.resolve();
    });
    expect(view.result.current?.phoneTaken).toBe(false);
    await advance(400);
    expect(check).toHaveBeenCalledTimes(2);
    expect(view.result.current).toEqual({ phoneTaken: false, checkingPhone: false });
  });

  it('fails open when the API errors or is rate limited', async () => {
    check.mockRejectedValue(Object.assign(new Error('AVAILABILITY_RATE_LIMITED'), { status: 429 }));
    const view = await renderHook(() => useSignupPhoneAvailability('+15145550000'));
    await advance(400);
    await advance(0);
    expect(view.result.current).toEqual({ phoneTaken: false, checkingPhone: false });
  });

  it('clears a taken result when the phone is cleared', async () => {
    check.mockResolvedValue({ taken: true });
    const view = await renderHook(({ p }: { p: string | null }) => useSignupPhoneAvailability(p), {
      initialProps: { p: '+15145550000' as string | null },
    });
    await advance(400);
    await advance(0);
    expect(view.result.current?.phoneTaken).toBe(true);
    await view.rerender({ p: null });
    expect(view.result.current).toEqual({ phoneTaken: false, checkingPhone: false });
  });
});

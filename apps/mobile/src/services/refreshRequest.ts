/** Startup stops waiting for a refresh after this long and continues with the saved session. */
export const STARTUP_REFRESH_TIMEOUT_MS = 5000;
/**
 * The request itself stays open longer so a late rotated refresh token can still be saved.
 * After this limit the request, including reading its body, is aborted.
 */
export const REFRESH_ABORT_TIMEOUT_MS = 60000;

export type RefreshRequestResult =
  | { ok: true; body: unknown }
  | { ok: false; reason: 'invalid_grant' | 'network' };

export async function fetchRefreshResponse(
  send: (signal: AbortSignal) => Promise<Response>
): Promise<RefreshRequestResult> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const aborted = new Promise<RefreshRequestResult>((resolve) => {
    timer = setTimeout(() => {
      controller.abort();
      resolve({ ok: false, reason: 'network' });
    }, REFRESH_ABORT_TIMEOUT_MS);
  });

  const request = (async (): Promise<RefreshRequestResult> => {
    try {
      const response = await send(controller.signal);
      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        return {
          ok: false,
          reason: err?.error === 'invalid_grant' ? 'invalid_grant' : 'network',
        };
      }
      return { ok: true, body: await response.json() };
    } catch {
      return { ok: false, reason: 'network' };
    }
  })();

  try {
    return await Promise.race([request, aborted]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

/** Stop waiting after timeoutMs without cancelling the underlying refresh. */
export function waitForRefresh<T>(
  promise: Promise<T>,
  timeoutMs: number,
  onTimeout: () => T
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => resolve(onTimeout()), timeoutMs);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

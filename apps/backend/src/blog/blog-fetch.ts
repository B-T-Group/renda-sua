const HEYCATCH_BASE = 'https://api.heycatch.ai/v1';
const REQUEST_TIMEOUT_MS = 8000;
const MAX_RETRY_WAIT_MS = 10_000;

export function blogApiKey(): string {
  return (process.env.HEYCATCH_API_KEY || '').trim();
}

export function buildHeyCatchUrl(path: string, params: Record<string, string>): string {
  const url = new URL(`${HEYCATCH_BASE}${path}`);
  url.searchParams.set('key', blogApiKey());
  for (const [name, value] of Object.entries(params)) {
    url.searchParams.set(name, value);
  }
  return url.toString();
}

function retryWaitMs(response: Response): number {
  const header = response.headers.get('retry-after');
  const raw = Number(header);
  const seconds = header && Number.isFinite(raw) && raw >= 0 ? raw : 1;
  return Math.min(seconds * 1000, MAX_RETRY_WAIT_MS);
}

async function fetchOnce(url: string): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchHeyCatch(url: string): Promise<Response> {
  const first = await fetchOnce(url);
  if (first.status !== 429) return first;
  await new Promise((resolve) => setTimeout(resolve, retryWaitMs(first)));
  return fetchOnce(url);
}

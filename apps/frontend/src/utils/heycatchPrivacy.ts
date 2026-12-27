export interface HeyCatchEvent {
  event: string;
  properties: Record<string, unknown>;
  [key: string]: unknown;
}

const DROP = Symbol('drop');

// SDK delivery and identity fields. Identity is restricted to opaque internal ids.
const PRESERVED = new Set([
  'token',
  'distinct_id',
  '$device_id',
  '$session_id',
  '$window_id',
  '$user_id',
  '$anon_distinct_id',
  '$insert_id',
  '$pageview_id',
  '$groups',
  '$lib',
  '$lib_version',
  '$os',
  '$os_version',
  '$browser',
  '$browser_version',
  '$raw_user_agent',
  '$user_agent',
  '$screen_name',
  '$prev_screen_name',
  '$timezone',
  '$config_defaults',
  '$initialization_time',
]);

const DROPPED = new Set([
  'title',
  '$title',
  '$initial_title',
  '$el_text',
  '$elements_chain',
  '$external_click_url',
  '$heatmap_data',
  '$snapshot_data',
  '$ip',
  'email',
  'name',
  'phone',
  'phone_number',
  'address',
  'password',
  'username',
  'fbc',
  'fbp',
]);

const CAMPAIGN_PARAMS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
]);

const SECRET_PATHS = new Set([
  'invite',
  'invites',
  'invitation',
  'invitations',
  'secret-refresh',
  'reset-password',
  'verify-email',
  'magic-link',
]);

const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const JWT = /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/;
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

function decode(value: string): string {
  try {
    return decodeURIComponent(value.replace(/\+/g, ' '));
  } catch {
    return value;
  }
}

function containsPersonalData(value: string): boolean {
  const decoded = decode(value);
  if (
    EMAIL.test(decoded) ||
    JWT.test(decoded) ||
    /\bBearer\s+\S+/i.test(decoded)
  ) {
    return true;
  }
  if (
    /^\d{4}-\d{2}-\d{2}(?:[T ][\d:.]+(?:Z|[+-]\d{2}:?\d{2})?)?$/i.test(decoded)
  ) {
    return false;
  }
  const withoutIds = decoded.replace(UUID, '');
  if (/\b(?:\d{1,3}\.){3}\d{1,3}\b/.test(withoutIds)) return true;
  const candidates = withoutIds.match(/\+?\d[\d\s().-]{5,}\d/g) ?? [];
  return candidates.some((c) => c.replace(/\D/g, '').length >= 7);
}

function sensitiveKey(key: string): boolean {
  if (DROPPED.has(key)) return true;
  const normalized = key.toLowerCase().replace(/[^a-z0-9]/g, '');
  return /password|passwd|secret|token|email|phone|authorization|credential|address|latitude|longitude|firstname|lastname|fullname/.test(
    normalized
  );
}

/** Keeps the route and safe campaign parameters; removes credentials and personal data. */
export function sanitizeHeyCatchUrl(value: string): string {
  if (!value || value === '$direct') return value;
  const withoutHash = value.split('#')[0];
  const queryIndex = withoutHash.indexOf('?');
  let base = queryIndex >= 0 ? withoutHash.slice(0, queryIndex) : withoutHash;
  const query = queryIndex >= 0 ? withoutHash.slice(queryIndex + 1) : '';
  base = base.replace(/^([a-z][a-z0-9+.-]*:\/\/)[^/?#]*@/i, '$1');

  let redactNext = false;
  base = base
    .split('/')
    .map((segment) => {
      if (redactNext && segment) {
        redactNext = false;
        return '[redacted]';
      }
      let decoded: string;
      try {
        decoded = decodeURIComponent(segment);
      } catch {
        return '[redacted]';
      }
      if (SECRET_PATHS.has(decoded.toLowerCase())) {
        redactNext = true;
        return segment;
      }
      if (
        decoded.includes('@') ||
        /^eyJ[A-Za-z0-9_-]+\./.test(decoded) ||
        (/^[A-Za-z0-9_-]{40,}$/.test(decoded) &&
          !/^[0-9a-f-]{36}$/i.test(decoded)) ||
        /^\+?\d{7,15}$/.test(decoded)
      ) {
        return '[redacted]';
      }
      return segment;
    })
    .join('/');

  const kept: string[] = [];
  for (const pair of query.split('&')) {
    if (!pair) continue;
    const eq = pair.indexOf('=');
    const key = eq >= 0 ? pair.slice(0, eq) : pair;
    const val = eq >= 0 ? pair.slice(eq + 1) : '';
    if (CAMPAIGN_PARAMS.has(key) && val && !containsPersonalData(val)) {
      kept.push(pair);
    }
  }
  return kept.length ? base + '?' + kept.join('&') : base;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function clean(
  value: unknown,
  key: string,
  depth: number,
  seen: WeakSet<object>
): unknown {
  if (PRESERVED.has(key) || key.startsWith('heycatch_')) return value;
  if (sensitiveKey(key)) return DROP;
  if (value === null || value === undefined) return value;
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    if (
      /(url|referrer|href|pathname|deeplink)$/i.test(key) ||
      /^[a-z][a-z0-9+.-]*:\/\//i.test(value) ||
      value.startsWith('/')
    ) {
      return sanitizeHeyCatchUrl(value);
    }
    // Preserve advertising attribution identifiers used by HeyCatch.
    if (
      /(^|_)(gclid|gbraid|wbraid|fbclid|msclkid|twclid|ttclid|li_fat_id|igshid|rdt_cid|epik|dclid|sccid|irclid)$/.test(
        key
      )
    ) {
      return EMAIL.test(value) || JWT.test(value) ? DROP : value;
    }
    return containsPersonalData(value) ? DROP : value;
  }
  if (value instanceof Date) return value;
  if (typeof value !== 'object') return DROP;
  if (depth > 6 || seen.has(value)) return DROP;
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      const out: unknown[] = [];
      for (const item of value) {
        if (key === '$elements' && isRecord(item)) {
          const element: Record<string, unknown> = {};
          for (const [k, v] of Object.entries(item)) {
            if (k === 'tag_name' || k === 'nth_child' || k === 'nth_of_type') {
              element[k] =
                typeof v === 'string' && containsPersonalData(v)
                  ? '[redacted]'
                  : v;
            } else if (
              (k === 'attr__href' || k === 'href') &&
              typeof v === 'string'
            ) {
              element[k] = sanitizeHeyCatchUrl(v);
            }
          }
          out.push(element);
        } else {
          const cleaned = clean(item, key, depth + 1, seen);
          if (cleaned !== DROP) out.push(cleaned);
        }
      }
      return out;
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') {
        continue;
      }
      const cleaned = clean(v, k, depth + 1, seen);
      if (cleaned !== DROP) out[k] = cleaned;
    }
    return out;
  } finally {
    seen.delete(value);
  }
}

/** Returns a sanitized copy, or null to drop the event if sanitizing fails. */
export function sanitizeHeyCatchEvent<T extends HeyCatchEvent>(
  event: T | null,
  context: Record<string, string> = {}
): T | null {
  if (!event) return event;
  try {
    const seen = new WeakSet<object>();
    const properties = clean(event.properties ?? {}, '', 0, seen) as Record<
      string,
      unknown
    >;
    const result: Record<string, unknown> = {
      ...event,
      properties: { ...properties, ...context },
    };
    for (const key of ['$set', '$set_once']) {
      if (key in event) {
        result[key] = clean(event[key], key, 0, seen);
      }
    }
    return result as T;
  } catch {
    return null;
  }
}

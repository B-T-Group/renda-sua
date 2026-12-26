export type AnalyticsValue =
  | string
  | number
  | boolean
  | null
  | AnalyticsValue[]
  | { [key: string]: AnalyticsValue };

export type AnalyticsProperties = { [key: string]: AnalyticsValue };

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const STRICT_UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}(?:[T ][\d:.]+(?:Z|[+-]\d{2}:?\d{2})?)?$/i;

const SENSITIVE_TOKENS = new Set([
  'password',
  'passwords',
  'passwd',
  'pwd',
  'passcode',
  'secret',
  'secrets',
  'token',
  'tokens',
  'authorization',
  'bearer',
  'cookie',
  'cookies',
  'jwt',
  'credential',
  'credentials',
  'apikey',
  'email',
  'emails',
  'mail',
  'phone',
  'phones',
  'telephone',
  'tel',
  'msisdn',
  'whatsappnumber',
  'otp',
  'pin',
  'cvv',
  'cvc',
  'cvv2',
  'iban',
  'swift',
  'pan',
  'address',
  'addresses',
  'street',
  'postal',
  'postcode',
  'zip',
  'zipcode',
  'latitude',
  'longitude',
  'lat',
  'lng',
  'lon',
  'coordinates',
  'ip',
  'firstname',
  'lastname',
  'fullname',
  'surname',
  'username',
  'birthdate',
  'birthday',
  'dob',
  'ssn',
  'passport',
]);

const SENSITIVE_KEYS = new Set([
  'code',
  'name',
  'firstname',
  'lastname',
  'fullname',
  'username',
  'customername',
  'clientname',
  'contactname',
  'recipientname',
  'card',
  'cardnumber',
  'cardnum',
  'creditcard',
  'debitcard',
  'cardlast4',
  'last4',
  'cardexpiry',
  'cardholder',
  'carddetails',
  'paymentmethodid',
  'accountnumber',
  'bankaccount',
  'mobilenumber',
  'mobilephone',
  'contact',
  'contactinfo',
  'loginhint',
  'apikey',
  'privatekey',
  'verificationcode',
  'authcode',
  'securitycode',
  'deliverycode',
  'message',
  'query',
  'searchquery',
  'searchterm',
  'comment',
  'comments',
  'notes',
  'note',
  'fbc',
  'fbp',
  'useragent',
]);

const ID_KEY = /(?:^id$|Id$|_id$|Ids$|_ids$|^orderNumber$|^order_number$)/;

function isSensitiveKey(key: string): boolean {
  const tokens = key
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  const joined = tokens.join('');
  if (SENSITIVE_KEYS.has(joined)) return true;
  if (tokens.some((t) => SENSITIVE_TOKENS.has(t))) return true;
  return /password|passwd|secret|token|email|phone|authorization|credential|cardnumber|creditcard|debitcard|msisdn/.test(
    joined
  );
}

function isSensitiveString(value: string, key: string): boolean {
  if (/[^\s@]+@[^\s@]+\.[^\s@]+/.test(value)) return true;
  if (/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/.test(value))
    return true;
  if (/\bBearer\s+\S+/i.test(value)) return true;
  if (STRICT_UUID.test(value) || ISO_DATE.test(value)) return false;
  if (ID_KEY.test(key) && /^[A-Za-z0-9_.:-]+$/.test(value)) {
    // Numeric card-like values are never forwarded, even under an id key.
    return /^\d{13,19}$/.test(value) && luhn(value);
  }
  const withoutIds = value.replace(UUID, '');
  if (/\b(?:\d{1,3}\.){3}\d{1,3}\b/.test(withoutIds)) return true;
  const candidates = withoutIds.match(/\+?\d[\d\s().-]{5,}\d/g) ?? [];
  return candidates.some((c) => c.replace(/\D/g, '').length >= 7);
}

function luhn(value: string): boolean {
  let sum = 0;
  let double = false;
  for (let i = value.length - 1; i >= 0; i--) {
    let d = Number(value[i]);
    if (double) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    double = !double;
  }
  return sum % 10 === 0;
}

/** Returns an opaque identifier, or undefined when the value could be personal data. */
export function safeAnalyticsId(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const id = value.trim();
  if (!id || id.length > 200) return undefined;
  if (STRICT_UUID.test(id)) return id;
  if (!/^[A-Za-z0-9_.:-]+$/.test(id)) return undefined;
  if (isSensitiveString(id, '')) return undefined;
  return id;
}

const DROP = Symbol('drop');

function clean(
  value: unknown,
  key: string,
  depth: number,
  seen: WeakSet<object>
): AnalyticsValue | typeof DROP {
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return DROP;
    const digits = String(value);
    if (/^\d{13,19}$/.test(digits) && luhn(digits)) return DROP;
    return value;
  }
  if (typeof value === 'string') {
    if (isSensitiveString(value, key)) return DROP;
    // URLs can carry credentials or personal data in query strings.
    if (/^https?:\/\//i.test(value)) {
      try {
        const url = new URL(value);
        return url.origin + url.pathname;
      } catch {
        return DROP;
      }
    }
    return value.length > 500 ? value.slice(0, 500) : value;
  }
  if (typeof value !== 'object' || depth >= 4) return DROP;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? DROP : value.toISOString();
  }
  if (seen.has(value)) return DROP;
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      const out: AnalyticsValue[] = [];
      for (const item of value.slice(0, 50)) {
        const cleaned = clean(item, key, depth + 1, seen);
        if (cleaned !== DROP) out.push(cleaned);
      }
      return out;
    }
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return DROP;
    const out: AnalyticsProperties = {};
    for (const [k, v] of Object.entries(value).slice(0, 50)) {
      if (
        k === '__proto__' ||
        k === 'constructor' ||
        k === 'prototype' ||
        k.startsWith('$') ||
        isSensitiveKey(k)
      ) {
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

export function sanitizeAnalyticsProperties(
  properties?: Record<string, unknown>
): AnalyticsProperties {
  if (!properties) return {};
  const result = clean(properties, '', 0, new WeakSet());
  return result !== DROP &&
    result !== null &&
    typeof result === 'object' &&
    !Array.isArray(result)
    ? result
    : {};
}

const ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Read the subject used as the local session key. The server remains responsible for verifying tokens. */
export function decodeTokenSubject(token?: string): string | undefined {
  try {
    if (!token) return undefined;
    const parts = token.split('.');
    if (parts.length !== 3) return undefined;
    let bits = 0;
    let value = 0;
    let encoded = '';
    for (const ch of parts[1]) {
      if (ch === '=') break;
      const c = ch === '-' ? '+' : ch === '_' ? '/' : ch;
      const n = ALPHABET.indexOf(c);
      if (n < 0) return undefined;
      value = ((value << 6) | n) & 0xffff;
      bits += 6;
      if (bits >= 8) {
        bits -= 8;
        const byte = (value >> bits) & 255;
        encoded += '%' + byte.toString(16).padStart(2, '0');
      }
    }
    const payload = JSON.parse(decodeURIComponent(encoded)) as {
      sub?: unknown;
    } | null;
    return text(payload?.sub);
  } catch {
    return undefined;
  }
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

/** The social endpoint returns a database user (id/first_name/last_name), not an Auth0 profile. */
export function socialSessionUser(raw: Record<string, unknown>, sub: string) {
  return {
    sub,
    email: text(raw.email),
    email_verified:
      typeof raw.email_verified === 'boolean' ? raw.email_verified : undefined,
    phone_number: text(raw.phone_number),
    given_name: text(raw.given_name) ?? text(raw.first_name),
    family_name: text(raw.family_name) ?? text(raw.last_name),
    picture: text(raw.picture),
  };
}

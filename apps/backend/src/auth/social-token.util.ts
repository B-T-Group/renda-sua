import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'crypto';

export type SocialProvider = 'google' | 'apple';

const PRIVATE_RELAY_RE = /@privaterelay\.appleid\.com$/i;

export function isApplePrivateRelayEmail(email?: string | null): boolean {
  if (!email) return false;
  return PRIVATE_RELAY_RE.test(email.trim());
}

export function generatePkcePair(): {
  codeVerifier: string;
  codeChallenge: string;
} {
  const codeVerifier = randomBytes(32).toString('base64url');
  const codeChallenge = createHash('sha256')
    .update(codeVerifier)
    .digest('base64url');
  return { codeVerifier, codeChallenge };
}

function deriveHmacKey(secret: string): Buffer {
  return createHash('sha256').update(secret || 'rendasua-social-dev-secret').digest();
}

export function signSocialToken<T extends Record<string, unknown>>(
  payload: T,
  secret: string,
  ttlSeconds: number
): string {
  const body = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
    nonce: randomBytes(8).toString('base64url'),
  };
  const encoded = Buffer.from(JSON.stringify(body), 'utf8').toString('base64url');
  const sig = createHmac('sha256', deriveHmacKey(secret))
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySocialToken<T extends Record<string, unknown>>(
  token: string | undefined | null,
  secret: string
): (T & { exp: number }) | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expected = createHmac('sha256', deriveHmacKey(secret))
    .update(encoded)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as T & { exp?: number };
    if (!parsed || typeof parsed.exp !== 'number') return null;
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed as T & { exp: number };
  } catch {
    return null;
  }
}

export function encryptProviderSecret(
  plaintext: string,
  secret: string
): string {
  const key = deriveHmacKey(secret);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return [
    iv.toString('base64url'),
    tag.toString('base64url'),
    encrypted.toString('base64url'),
  ].join('.');
}

export function decryptProviderSecret(
  ciphertext: string,
  secret: string
): string | null {
  try {
    const parts = ciphertext.split('.');
    if (parts.length !== 3) return null;
    const [ivB64, tagB64, dataB64] = parts;
    const key = deriveHmacKey(secret);
    const decipher = createDecipheriv(
      'aes-256-gcm',
      key,
      Buffer.from(ivB64, 'base64url')
    );
    decipher.setAuthTag(Buffer.from(tagB64, 'base64url'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataB64, 'base64url')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
}

export function parseProviderSubFromAuth0Sub(
  auth0Sub: string,
  fallbackProvider: SocialProvider
): { provider: SocialProvider; providerSub: string } {
  const trimmed = String(auth0Sub || '').trim();
  const pipeIdx = trimmed.indexOf('|');
  if (pipeIdx === -1) {
    return { provider: fallbackProvider, providerSub: trimmed };
  }
  const prefix = trimmed.slice(0, pipeIdx).toLowerCase();
  const sub = trimmed.slice(pipeIdx + 1);
  if (prefix === 'google-oauth2' || prefix === 'google') {
    return { provider: 'google', providerSub: sub };
  }
  if (prefix === 'apple') {
    return { provider: 'apple', providerSub: sub };
  }
  return { provider: fallbackProvider, providerSub: sub || trimmed };
}

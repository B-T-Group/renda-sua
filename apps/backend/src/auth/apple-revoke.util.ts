import { createSign } from 'crypto';

export interface AppleClientSecretInput {
  teamId: string;
  keyId: string;
  clientId: string;
  privateKey: string;
  nowSeconds?: number;
}

function normalizePem(raw: string): string {
  return raw.includes('\\n') ? raw.replace(/\\n/g, '\n') : raw;
}

/**
 * Builds an ES256 client_secret JWT for Apple's /auth/revoke endpoint (TN3194).
 */
export function buildAppleClientSecretJwt(
  input: AppleClientSecretInput
): string {
  const iat = input.nowSeconds ?? Math.floor(Date.now() / 1000);
  const exp = iat + 300;
  const header = Buffer.from(
    JSON.stringify({ alg: 'ES256', kid: input.keyId, typ: 'JWT' }),
    'utf8'
  ).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({
      iss: input.teamId,
      iat,
      exp,
      aud: 'https://appleid.apple.com',
      sub: input.clientId,
    }),
    'utf8'
  ).toString('base64url');
  const signingInput = `${header}.${payload}`;
  const signer = createSign('SHA256');
  signer.update(signingInput);
  signer.end();
  const signature = signer.sign({
    key: normalizePem(input.privateKey),
    dsaEncoding: 'ieee-p1363',
  });
  return `${signingInput}.${signature.toString('base64url')}`;
}

export interface RevokeAppleTokenInput extends AppleClientSecretInput {
  token: string;
  tokenTypeHint?: 'refresh_token' | 'access_token';
}

export async function revokeAppleToken(
  input: RevokeAppleTokenInput
): Promise<{ ok: boolean; status: number }> {
  const clientSecret = buildAppleClientSecretJwt(input);
  const params = new URLSearchParams({
    client_id: input.clientId,
    client_secret: clientSecret,
    token: input.token,
    token_type_hint: input.tokenTypeHint ?? 'refresh_token',
  });
  const response = await fetch('https://appleid.apple.com/auth/revoke', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params.toString(),
  });
  return { ok: response.ok, status: response.status };
}
